# Registro de Configuración en Producción — Telefonía y WebRTC (SismaSalud)

> Documento de línea base verificada en producción (`2026-12-01`). Contiene la arquitectura exacta, puertos, reglas de firewall, servicios, dialplan y configuración WebRTC funcional para evitar regresiones futuras.

---

## 1. Topología y Servidores

| Componente | Servidor | IP Pública | Función |
| :--- | :--- | :--- | :--- |
| **App Web + Backend + Nginx** | Oracle Cloud (`ubuntu`) | `158.101.118.34` | `soporte.factorres.com`, `soporteclientes.factorres.com`, Fastify (`:4000`, PM2 `chatbotsoporte`), PostgreSQL, túnel AMI `asterisk-tunnel.service` (`127.0.0.1:5038 -> 172.18.0.20:5038`) |
| **Central Telefónica + Coturn** | Linode (`root`) | `192.155.95.48` | Docker stack `/opt/freepbx` (`freepbx-freepbx-1` FreePBX 17 / Asterisk 21.10.2 en `172.18.0.20`, `freepbx-db-1` MariaDB en `172.18.0.10`), `coturn 4.6.1` en el host |
| **Troncal SIP Saliente** | Telnyx | `sip.telnyx.com` | Troncal PJSIP `[telnyx]` / `[telnyx_auth]` (`contact_user=<ver pjsip.endpoint_custom_post.conf>`, CallerID verificado `+573245760052`) |

> [!IMPORTANT]
> **Regla crítica de Docker en Linode:** `freepbx-freepbx-1` **NO debe** pasar a `network_mode: host`. Opera en la red bridge `freepbxint` (`172.18.0.0/16`) con IP fija `172.18.0.20` para mantener conectividad DNS hacia `db` (`172.18.0.10`).

---

## 2. Puertos, Firewall e `iptables` (Linode `192.155.95.48`)

El firewall externo de Linode permite únicamente **TCP `22, 80, 443`** y **UDP `5060, 10000–20000`** (puertos como `3478` están filtrados externamente). Por eso el rango **`10000–20000` UDP** se dividió limpiamente entre Asterisk y Coturn:

| Rango / Puerto | Protocolo | Destino | Propósito |
| :--- | :--- | :--- | :--- |
| `80`, `443` | TCP | `172.18.0.20` (Docker) | Apache FreePBX + proxy `ws://127.0.0.1:8088` desde Nginx (`/ws`) |
| `5060` | UDP | `172.18.0.20:5060` | Señalización SIP PJSIP (`0.0.0.0-udp`, troncal Telnyx) |
| `5038` | TCP | `172.18.0.20:5038` | Asterisk Manager Interface (AMI), solo desde `158.101.118.34` y vía túnel SSH |
| **`10000–18999`** | **UDP** | **`172.18.0.20:10000-18999`** | **RTP de Asterisk** (DNAT en `PREROUTING` + `ACCEPT` en `DOCKER-USER`) |
| **`19000`** | **UDP** | **Host Linode (`coturn`)** | **Servidor STUN/TURN (`listening-port=19000`)** |
| **`19001–20000`** | **UDP** | **Host Linode (`coturn`)** | **Puertos relay asignados por Coturn (`min-port` / `max-port`)** |

### Reglas persistentes en `/etc/iptables/rules.v4` (Linode)
```text
-A FORWARD -d 172.18.0.20/32 -p tcp -m tcp --dport 5038 -j ACCEPT
-A DOCKER-USER -d 172.18.0.20/32 -p udp -m udp --dport 10000:18999 -j ACCEPT
-A PREROUTING -s 158.101.118.34/32 -p tcp -m tcp --dport 5038 -j DNAT --to-destination 172.18.0.20:5038
-A PREROUTING -i eth0 -p udp -m udp --dport 10000:18999 -j DNAT --to-destination 172.18.0.20:10000-18999
```

---

## 3. Configuración de Coturn (`/etc/turnserver.conf` en Linode)

Servicio systemd: `coturn.service` (`4.6.1`), escuchando en puerto UDP `19000` dentro del rango permitido por el firewall externo.

```ini
listening-port=19000
listening-ip=0.0.0.0
external-ip=192.155.95.48
realm=sip.factorres.com
lt-cred-mech
user=<ver /etc/turnserver.conf>
min-port=19001
max-port=20000
no-multicast-peers
no-cli
allowed-peer-ip=192.155.95.48
allowed-peer-ip=172.18.0.20
allow-loopback-peers
```

> [!WARNING]
> **No eliminar `allowed-peer-ip=172.18.0.20` ni `allow-loopback-peers`:** sin ellos, Coturn 4.6.1 rechaza con `403 Forbidden IP` los canales relay hacia la IP interna de Asterisk (`172.18.0.20`, anunciada como candidato `host` en el SDP de Asterisk).

---

## 4. Configuración de Asterisk / FreePBX (`/var/lib/docker/volumes/freepbx_etc_data/_data/asterisk/`)

### A. Rango RTP (`rtp_additional.conf` y `rtp_custom.conf`)
* `rtp_additional.conf`: `rtpstart=10000`, `rtpend=18999`, `rtpchecksums=yes`, `strictrtp=yes`
* `rtp_custom.conf`:
```ini
[general](+)
rtpstart=10000
rtpend=18999
```
*(No ampliar `rtpend` por encima de `18999` para no chocar con los puertos `19000–20000` de Coturn).*

### B. Endpoints WebRTC y Troncal Telnyx (`pjsip.endpoint_custom_post.conf` y `pjsip.aor_custom_post.conf`)
* **Extensiones `101`, `102`, `103`:**
  Todas incluyen:
  ```ini
  from_domain=192.155.95.48
  rtp_symmetric=yes
  rewrite_contact=yes
  force_rport=yes
  media_use_received_transport=yes
  ```
  `from_domain=192.155.95.48` evita que Asterisk envíe el ID hexadecimal del contenedor Docker (si empieza por dígito, JsSIP rechaza los `OPTIONS` de qualify y marca la extensión como `Unavailable`, rompiendo colas y `ChanSpy`).
* **Troncal `[telnyx]`:**
  `transport=0.0.0.0-udp`, `context=from-trunk`, `disallow=all`, `allow=alaw,ulaw`, `from_domain=sip.telnyx.com`, `contact_user=<ver pjsip.endpoint_custom_post.conf>`, `callerid=SismaSalud <+573245760052>`, `send_pai=yes`, `send_rpid=yes`, `trust_id_outbound=yes`, `direct_media=no`, `rtp_symmetric=yes`, `force_rport=yes`, `rewrite_contact=yes`, `media_address=192.155.95.48`. Credenciales en `pjsip.auth_custom_post.conf`.

### C. Dialplan, Colas y Horarios (`extensions_custom.conf` + `cron`)
* **Horarios (`America/Bogota`) en `[from-internal-custom]` (`standby`):**
  * Festivos (`holidays/${TODAY}` en AstDB) -> `[sub-standby-handler]`.
  * Lunes a viernes `08:00–11:59` y `13:00–16:59`, sábados `09:00–11:59` -> Cola `400` (`ext-queues,400,1`).
  * Resto de horarios (almuerzo, noches, fines de semana) -> `[sub-standby-handler]` -> Cola `500` (sin `maxwait`: llamadas permanecen en espera indefinidamente).
* **Cola `500`:** contiene los agentes web (`102`, `103`) y el miembro dinámico `Local/s@sub-standby-mobile/n` (`[sub-standby-mobile]` marca por `PJSIP/+${TARGET}@telnyx` con `b(add_header_telnyx^add^1)`).
* **Traspaso automático de Cola `400` a `500` al cierre de jornada:**
  Script `/usr/local/bin/transfer_400_to_500.sh` ejecutado por `crontab` de `root` a las `17:00` y `22:00` UTC (`12:00` y `17:00` hora Colombia lunes a viernes; `17:00` UTC = `12:00` COL sábados).
* **Marcación saliente a clientes (`_3XXXXXXXXX`, `_573XXXXXXXXX`, `_00573XXXXXXXXX`, `_60XXXXXXXX`):**
  Enruta por `PJSIP/+57${EXTEN}@telnyx` con CallerID `"SismaSalud" <+573245760052>` y subrutina `[add_header_telnyx]`.
* **Logs persistentes (`asterisk.conf`):** `verbose = 3` activado; `/var/log/asterisk/full` registra eventos completos de llamadas.

---

## 5. Configuración Backend, Nginx y Frontends (Oracle `158.101.118.34`)

### A. Proxy y Servicios
* **Nginx (`/etc/nginx/sites-enabled/chatbotsoporte` y `chatbotsoporte-clientes`):**
  * `soporte.factorres.com` -> `web/dist`, API en `127.0.0.1:4000`, `/ws` proxied a `http://192.155.95.48/ws`.
  * `soporteclientes.factorres.com` -> `client-web/dist`, API y `/socket.io/` en `127.0.0.1:4000`, `/ws` proxied a `http://192.155.95.48/ws`.
* **Túnel AMI (`/etc/systemd/system/asterisk-tunnel.service`):** mantiene reenvío local `-L 5038:172.18.0.20:5038` hacia Linode.
* **Backend (`/var/www/chatbotsoporte/server` bajo PM2 `chatbotsoporte`):**
  * `/var/www/chatbotsoporte/server/src/telephony/routes.ts`: incluye `import { requireStaff } from '../auth/routes';` y `import { prisma } from '../db';` para `GET/POST /api/telephony/outbound-history` y `/standby-balance` (Telnyx `/v2/balance`).
  * Variables en `server/.env`: `PBX_API_URL`, `PBX_API_TOKEN`, `PBX_SIP_DOMAIN` (sin claves Zadarma).

### B. WebRTC en Frontend (`web` y `client-web`)
* **Servidores ICE configurados en los 3 puntos WebRTC:**
  1. `/var/www/chatbotsoporte/web/src/context/WebphoneContext.tsx` (entrante y saliente)
  2. `/var/www/chatbotsoporte/web/src/components/StandbyCallModal.tsx`
  3. `/var/www/chatbotsoporte/client-web/src/components/StandbyCallModal.tsx`
  ```ts
  iceServers: [
    { urls: ['stun:stun.l.google.com:19302'] },
    { urls: ['turn:192.155.95.48:19000?transport=udp'], username: '<ver .env.production>', credential: '<ver archivo fuente / /etc/turnserver.conf>' },
  ]
  ```
* **Recolección ICE:** espera candidato `typ relay` (o máximo `1200 ms` fallback si ya hay `srflx`/`host`) antes de llamar `eventData.ready()` una sola vez. Nunca resolver inmediatamente sobre `169.254.x.x` (`typ host` link-local).
* **Evento `peerconnection` en llamadas salientes (`WebphoneContext.tsx`):** `peerconnection`, `icecandidate`, `progress`, `confirmed`, `ended` y `failed` deben pasarse dentro de `options.eventHandlers` **antes** de invocar `phoneRef.current.call(targetUri, options)`, porque JsSIP dispara `peerconnection` sincrónicamente dentro de `.call()`.
* **Historial saliente (`FloatingDialer.tsx`):** `POST /api/telephony/outbound-history` se llama únicamente al iniciar marcación en `handleStartCall` usando el wrapper `api()` de `web/src/lib/api.ts` (nunca dentro del `useEffect([activeCall])`).
* **Portal clientes (`client-web/src/components/StandbyCallModal.tsx`):** consulta posición real en `data.queues['500']` / `data.queues['400']` y pasa a estado `connected` al detectar `data.isBridged || standbyExt?.status === 'in_call'`.

---

## 6. Checklist Rápido de Verificación Post-Cambio

Si alguna vez se reinician contenedores, servidores o se despliega código nuevo, verificar con estos comandos:

```bash
# En Linode (192.155.95.48):
systemctl is-active coturn
docker exec freepbx-freepbx-1 asterisk -rx 'rtp show settings'        # Debe ser 10000 - 18999
docker exec freepbx-freepbx-1 asterisk -rx 'pjsip show contacts'        # 101/103 Avail, telnyx NonQual
docker exec freepbx-freepbx-1 asterisk -rx 'queue show 500'           # Local/s@sub-standby-mobile/n presente
iptables -t nat -L PREROUTING -n | grep 10000                         # DNAT 10000:18999 -> 172.18.0.20

# En Oracle (158.101.118.34):
pm2 status chatbotsoporte                                             # online
systemctl is-active asterisk-tunnel                                   # active
curl -s -o /dev/null -w '%{http_code}\n' https://soporte.factorres.com/api/telephony/status   # 200
```
