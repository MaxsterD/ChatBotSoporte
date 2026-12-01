import { requireStaff } from '../auth/routes';
import { prisma } from '../db';
import type { FastifyPluginAsync } from 'fastify';
import { amiService } from './amiService';
import { getIo } from '../realtime/io';
import { telephonyAuditService } from './auditService';

let activeCallerInfo: { name?: string; clinic?: string; phone?: string; email?: string; timestamp?: number } | null = null;

function parseBody<T = any>(body: any): T {
  if (typeof body === 'string') {
    try {
      return JSON.parse(body);
    } catch {
      return {} as T;
    }
  }
  return (body || {}) as T;
}

export const telephonyRoutes: FastifyPluginAsync = async (app) => {
  // Estado completo actual
  app.get('/status', async (_req, reply) => {
    return reply.send(amiService.getState());
  });

  // Espiar / Susurrar / Intervenir
  app.post('/spy', async (req, reply) => {
    const { supervisorExten, targetExten, mode = 'spy' } = parseBody(req.body);
    if (!supervisorExten || !targetExten) {
      return reply.code(400).send({ error: 'Faltan parámetros supervisorExten o targetExten' });
    }
    const res = await amiService.spyExtension(supervisorExten, targetExten, mode);
    return reply.send(res);
  });

  // Forzar colgado
  app.post('/hangup', async (req, reply) => {
    const { channel, exten } = parseBody(req.body);
    try {
      const res = await amiService.hangupChannel(channel, exten || '101');
      await telephonyAuditService.recordCallEnded({ exten: exten || '101', reason: 'SUPERVISOR_HANGUP' }).catch(() => {});
      return reply.send(res);
    } catch (err: any) {
      app.log.error(err, 'Error en /hangup');
      return reply.code(500).send({ error: err.message || 'Error al colgar canal' });
    }
  });

  // Originar llamada saliente a celular o cliente
  app.post('/outbound-call', async (req, reply) => {
    const { phone, advisorExten } = parseBody(req.body);
    if (!phone) {
      return reply.code(400).send({ error: 'Falta parámetro phone' });
    }
    try {
      const res = await amiService.outboundCall(phone, advisorExten || '101');
      return reply.send(res);
    } catch (err: any) {
      app.log.error(err, 'Error en /outbound-call');
      return reply.code(500).send({ error: err.message || 'Error al originar llamada saliente' });
    }
  });

  // Pausar / Despausar en Cola
  app.post('/pause', async (req, reply) => {
    const { exten, paused } = parseBody(req.body);
    if (!exten) {
      return reply.code(400).send({ error: 'Falta parámetro exten' });
    }
    const res = await amiService.setQueuePause(exten, !!paused);
    return reply.send(res);
  });

  // Activar / Desactivar DND (No Molestar) en Asterisk
  app.post('/dnd', async (req, reply) => {
    const { exten, enabled } = parseBody(req.body);
    if (!exten) {
      return reply.code(400).send({ error: 'Falta parámetro exten' });
    }
    const res = await amiService.setDND(exten, !!enabled);
    return reply.send(res);
  });

  // Notificación de llamada contestada
  app.post('/answered', async (req, reply) => {
    const { exten, advisorName, advisorId, callerName, callerClinic, callerPhone, callerDisplayName } = parseBody(req.body);
    amiService.notifyAnswered(exten || '101', advisorName, {
      callerName,
      callerClinic,
      callerPhone,
      callerDisplayName,
    });
    await telephonyAuditService.recordCallAnswered({ exten: exten || '101', advisorName, advisorId }).catch(() => {});
    return reply.send({ ok: true });
  });

  // Notificación de llamada rechazada por un asesor
  app.post('/call-rejected', async (req, reply) => {
    const { exten, advisorName, advisorId } = parseBody(req.body);
    const log = await telephonyAuditService.recordCallRejected({ exten: exten || '101', advisorName, advisorId });
    return reply.send({ ok: true, log });
  });

  // Notificación de llamada finalizada
  app.post('/ended', async (req, reply) => {
    const { exten, reason, callerClinic, callerName } = parseBody(req.body);
    amiService.notifyEnded(exten || '101', { callerClinic, callerName });
    await telephonyAuditService.recordCallEnded({ exten: exten || '101', reason }).catch(() => {});
    activeCallerInfo = null;
    return reply.send({ ok: true });
  });

  // Notificación de llamada iniciada desde cliente
  app.post('/call-initiated', async (req, reply) => {
    const body = parseBody(req.body);
    const log = await telephonyAuditService.recordCallInitiated(body);
    return reply.send({ ok: true, log });
  });

  // Registrar metadatos del cliente que está llamando
  app.post('/caller-info', async (req, reply) => {
    const { name, clinic, phone, email, clientId } = parseBody(req.body);
    activeCallerInfo = {
      name: name || '',
      clinic: clinic || '',
      phone: phone || '',
      email: email || '',
      timestamp: Date.now(),
    };
    getIo()?.emit('telephony:incoming_caller_details', activeCallerInfo);

    // Registrar en auditoría
    await telephonyAuditService.recordCallInitiated({ name, clinic, phone, email, clientId }).catch(() => {});

    return reply.send({ ok: true, data: activeCallerInfo });
  });

  // Obtener los datos del último cliente en llamada
  app.get('/caller-info', async (_req, reply) => {
    return reply.send(activeCallerInfo || {});
  });

  // Auditoría e Historial de Llamadas
  app.get<{
    Querystring: { status?: string; search?: string; dateFrom?: string; dateTo?: string; limit?: string; offset?: string };
  }>('/audit', async (req, reply) => {
    const { status, search, dateFrom, dateTo, limit, offset } = req.query || {};
    const data = await telephonyAuditService.getAuditLogs({
      status,
      search,
      dateFrom,
      dateTo,
      limit: limit ? parseInt(limit, 10) : 50,
      offset: offset ? parseInt(offset, 10) : 0,
    });
    return reply.send(data);
  });

  // Obtener días festivos configurados
  app.get('/holidays', async (_req, reply) => {
    try {
      const res = await amiService.getHolidays();
      return reply.send(res);
    } catch (err: any) {
      return reply.code(500).send({ error: err.message || 'Error consultando festivos' });
    }
  });

  // Agregar día festivo
  app.post('/holidays', async (req, reply) => {
    try {
      const { date, name } = parseBody(req.body);
      if (!date || !name) {
        return reply.code(400).send({ error: 'Faltan parámetros date o name' });
      }
      const res = await amiService.addHoliday(date, name);
      return reply.send(res);
    } catch (err: any) {
      return reply.code(500).send({ error: err.message || 'Error guardando festivo' });
    }
  });

  // Eliminar día festivo
  app.delete<{ Params: { date: string } }>('/holidays/:date', async (req, reply) => {
    try {
      const { date } = req.params;
      const res = await amiService.deleteHoliday(date);
      return reply.send(res);
    } catch (err: any) {
      return reply.code(500).send({ error: err.message || 'Error eliminando festivo' });
    }
  });

  // Restablecer festivos predeterminados
  app.post('/holidays/seed', async (req, reply) => {
    try {
      const res = await amiService.seedHolidays();
      return reply.send(res);
    } catch (err: any) {
      return reply.code(500).send({ error: err.message || 'Error restableciendo festivos' });
    }
  });

  // Obtener configuración de Standby / Guardia
  app.get('/standby-config', async (_req, reply) => {
    try {
      const res = await amiService.getStandbyConfig();
      return reply.send(res);
    } catch (err: any) {
      return reply.code(500).send({ error: err.message || 'Error obteniendo configuración standby' });
    }
  });

  // Guardar configuración de Standby / Guardia
  app.post('/standby-config', async (req, reply) => {
    try {
      const body = parseBody(req.body);
      const res = await amiService.setStandbyConfig(body);
      return reply.send(res);
    } catch (err: any) {
      return reply.code(500).send({ error: err.message || 'Error guardando configuración standby' });
    }
  });

    // Auditoría en vivo de llamadas de Guardia Standby a celulares
  app.post('/standby-audit', async (req, reply) => {
    try {
      const data = parseBody(req.body);
      const log = await telephonyAuditService.recordStandbyCall(data);
      return reply.send({ ok: true, log });
    } catch (err: any) {
      app.log.error(err, 'Error procesando auditoría standby');
      return reply.code(500).send({ error: err.message || 'Error procesando auditoría standby' });
    }
  });

  // Consultar historial directo de llamadas a celular standby
  app.get('/standby-calls', async (_req, reply) => {
    try {
      const logs = await prisma.callAuditLog.findMany({
        where: {
          OR: [
            { advisorExten: { startsWith: '+' } },
            { advisorName: { contains: 'Guardia' } },
            { outcome: { in: ['ADVISOR_REJECTED', 'INSUFFICIENT_FUNDS'] } },
          ],
        },
        orderBy: { createdAt: 'desc' },
        take: 30,
      });
      return reply.send({ ok: true, calls: logs });
    } catch (err: any) {
      return reply.code(500).send({ error: err.message });
    }
  });

  // Consultar saldo de Zadarma si existen credenciales API en env
  app.get('/standby-balance', async (_req, reply) => {
    try {
      const key = process.env.ZADARMA_API_KEY || '';
      const secret = process.env.ZADARMA_API_SECRET || '';
      if (!key || !secret) {
        return reply.send({
          configured: false,
          message: 'Sin claves API de Zadarma configuradas en el servidor.',
        });
      }
      const crypto = await import('crypto');
      const method = '/v1/info/balance/';
      const paramsString = 'format=json';
      const md5Hash = crypto.createHash('md5').update(paramsString, 'utf8').digest('hex');
      const dataString = method + paramsString + md5Hash;
      const hmacHex = crypto.createHmac('sha1', secret).update(dataString, 'utf8').digest('hex');
      const signature = Buffer.from(hmacHex, 'utf8').toString('base64');
      const authHeader = `${key}:${signature}`;

      const res = await fetch(`https://api.zadarma.com${method}?${paramsString}`, {
        headers: { Authorization: authHeader },
      });
      const data = (await res.json()) as Record<string, any>;
      return reply.send({ configured: true, ...data });
    } catch (err: any) {
      return reply.send({ configured: false, error: err.message });
    }
  });

  // Guardar credenciales de API Zadarma para saldo en vivo
  app.post('/standby-balance-keys', async (req, reply) => {
    try {
      const { apiKey, apiSecret } = parseBody(req.body);
      if (!apiKey || !apiSecret) {
        return reply.code(400).send({ error: 'Faltan apiKey o apiSecret' });
      }
      const k = String(apiKey).trim();
      const s = String(apiSecret).trim();
      process.env.ZADARMA_API_KEY = k;
      process.env.ZADARMA_API_SECRET = s;

      const fs = await import('fs');
      const path = await import('path');
      const envPath = path.resolve(process.cwd(), '.env');
      let envContent = fs.existsSync(envPath) ? fs.readFileSync(envPath, 'utf8') : '';
      if (envContent.includes('ZADARMA_API_KEY=')) {
        envContent = envContent.replace(/ZADARMA_API_KEY=.*/g, `ZADARMA_API_KEY=${k}`);
      } else {
        envContent += `
ZADARMA_API_KEY=${k}`;
      }
      if (envContent.includes('ZADARMA_API_SECRET=')) {
        envContent = envContent.replace(/ZADARMA_API_SECRET=.*/g, `ZADARMA_API_SECRET=${s}`);
      } else {
        envContent += `
ZADARMA_API_SECRET=${s}`;
      }
      fs.writeFileSync(envPath, envContent, 'utf8');

      const crypto = await import('crypto');
      const method = '/v1/info/balance/';
      const paramsString = 'format=json';
      const md5Hash = crypto.createHash('md5').update(paramsString, 'utf8').digest('hex');
      const dataString = method + paramsString + md5Hash;
      const hmacHex = crypto.createHmac('sha1', s).update(dataString, 'utf8').digest('hex');
      const signature = Buffer.from(hmacHex, 'utf8').toString('base64');
      const authHeader = `${k}:${signature}`;

      const res = await fetch(`https://api.zadarma.com${method}?${paramsString}`, {
        headers: { Authorization: authHeader },
      });
      const data = (await res.json()) as Record<string, any>;
      return reply.send({ ok: true, configured: true, ...data });
    } catch (err: any) {
      return reply.code(500).send({ error: err.message });
    }
  });

  // Probar llamada a celular de guardia
  app.post('/standby-test-call', async (req, reply) => {
    try {
      const { phone } = parseBody(req.body);
      if (!phone) {
        return reply.code(400).send({ error: 'Número telefónico requerido' });
      }
      const res = await amiService.testStandbyCall(phone);
      return reply.send(res);
    } catch (err: any) {
      return reply.code(500).send({ error: err.message || 'Error ejecutando llamada de prueba' });
    }
  });

  // Historial de llamadas salientes por usuario autenticado
  app.get('/outbound-history', async (req, reply) => {
    try {
      const user = requireStaff(req);
      const rows = await prisma.callAuditLog.findMany({
        where: { advisorId: user.id, callId: { startsWith: 'outbound-' } },
        orderBy: { createdAt: 'desc' },
        take: 20,
        select: { id: true, clientPhone: true, clientName: true, createdAt: true },
      });
      return reply.send({ ok: true, history: rows });
    } catch (err: any) {
      app.log.error(err, 'Error en GET /outbound-history');
      return reply.code(err?.statusCode || 401).send({ error: err?.message || 'No autorizado' });
    }
  });

  app.post('/outbound-history', async (req, reply) => {
    try {
      const user = requireStaff(req);
      const { phone, name } = parseBody(req.body);
      if (!phone) return reply.code(400).send({ error: 'Teléfono requerido' });
      const row = await prisma.callAuditLog.create({
        data: {
          callId: `outbound-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
          clientName: String(name || `Cliente (+57 ${phone})`),
          clientPhone: String(phone),
          advisorId: user.id,
          advisorName: user.name,
          status: 'COMPLETED',
          outcome: 'OUTBOUND_CALL',
          startedAt: new Date(),
        },
      });
      app.log.info({ userId: user.id, phone }, 'Llamada saliente registrada en historial');
      return reply.send({ ok: true, item: row });
    } catch (err: any) {
      app.log.error(err, 'Error en POST /outbound-history');
      return reply.code(err?.statusCode || 401).send({ error: err?.message || 'No autorizado' });
    }
  });
};
