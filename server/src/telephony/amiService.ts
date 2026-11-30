import { emitToConsultants, getIo } from '../realtime/io';
import { env } from '../env';

export interface ExtensionInfo {
  exten: string;
  name: string;
  status: 'idle' | 'ringing' | 'in_call' | 'dnd' | 'offline';
  statusText: string;
  channel?: string;
  callerNum?: string;
  callerName?: string;
  callStartTime?: number | null;
  paused: boolean;
  callsTaken: number;
}

export interface QueueInfo {
  id: string;
  name: string;
  callsWaiting: number;
  holdTime: number;
  talkTime: number;
  completed: number;
  abandoned: number;
}

export interface ScheduleInfo {
  activeQueue: string;
  activeQueueName: string;
  isConventional: boolean;
  activeReason: string;
  isHoliday: boolean;
  holidayName: string;
  currentTime: string;
  dayOfWeek: number;
  timezone: string;
}

export interface PbxState {
  connected: boolean;
  extensions: ExtensionInfo[];
  queue: QueueInfo;
  queues?: { [id: string]: QueueInfo };
  schedule?: ScheduleInfo;
  hasWebCaller?: boolean;
  isBridged?: boolean;
  bridgedAdvisor?: { exten: string; name: string } | null;
  bridgedDuration?: number;
  isRinging?: boolean;
  ringingAdvisor?: { exten: string; name: string } | null;
  queuePosition?: number;
  callsWaiting?: number;
  timestamp: number;
}

const LINODE_API_URL = env.PBX_API_URL || 'http://127.0.0.1:8088/api_internal.php';
const LINODE_API_TOKEN = env.PBX_API_TOKEN || '';

class AmiService {
  private pollTimer: NodeJS.Timeout | null = null;
  private isConnected = false;
  private prevStatus101: string = 'idle';
  private prevBridged = false;

  private lastState: PbxState = {
    connected: false,
    extensions: [
      {
        exten: '101',
        name: 'Soporte1',
        status: 'offline',
        statusText: 'Desconectado',
        paused: false,
        callsTaken: 0,
      },
    ],
    queue: {
      id: '500',
      name: 'Cola Standby',
      callsWaiting: 0,
      holdTime: 0,
      talkTime: 0,
      completed: 0,
      abandoned: 0,
    },
    timestamp: Date.now(),
  };

  public start() {
    this.pollStatus();
    this.pollTimer = setInterval(() => {
      this.pollStatus().catch(() => {});
    }, 2000);
  }

  public async pollStatus(): Promise<PbxState> {
    try {
      const url = `${LINODE_API_URL}?token=${encodeURIComponent(LINODE_API_TOKEN)}&action=status`;
      const res = await fetch(url, { signal: AbortSignal.timeout(3000) });
      if (!res.ok) {
        throw new Error(`HTTP ${res.status}`);
      }
      const data = (await res.json()) as PbxState;
      if (data && data.extensions) {
        this.isConnected = true;
        this.lastState = data;

        const ext101 = data.extensions.find((e) => e.exten === '101');
        const currStatus = ext101 ? ext101.status : 'offline';

        // Detectar si contestó la llamada mediante puenteo de audio o cambio de estado
        const isBridgedNow = !!data.isBridged;
        const bridgedExt = data.bridgedAdvisor?.exten || ext101?.exten || '101';
        const advisorName = data.bridgedAdvisor?.name || ext101?.name;

        if (!this.prevBridged && isBridgedNow) {
          this.notifyAnswered(bridgedExt, advisorName);
        } else if (this.prevBridged && !isBridgedNow) {
          this.notifyEnded(bridgedExt);
        }
        this.prevBridged = isBridgedNow;
        this.prevStatus101 = currStatus;

        emitToConsultants('pbx:update', this.lastState);
        getIo()?.emit('telephony:status', this.lastState);
      }
    } catch (err: any) {
      this.isConnected = false;
      this.lastState.connected = false;
    }
    return this.lastState;
  }

  public getState(): PbxState {
    return this.lastState;
  }

  public notifyAnswered(exten: string = '101', advisorName?: string, meta: Record<string, any> = {}) {
    getIo()?.emit('telephony:call_answered', { exten, advisorName, ...meta, timestamp: Date.now() });
  }

  public notifyEnded(exten: string = '101', meta: Record<string, any> = {}) {
    getIo()?.emit('telephony:call_ended', { exten, ...meta, timestamp: Date.now() });
  }

  private async callLinode(action: string, params: Record<string, any> = {}): Promise<any> {
    const body = new URLSearchParams({
      action,
      ...params,
    });
    const res = await fetch(LINODE_API_URL, {
      method: 'POST',
      headers: {
        'X-Telephony-Token': LINODE_API_TOKEN,
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: body.toString(),
      signal: AbortSignal.timeout(4000),
    });
    if (!res.ok) {
      throw new Error(`Error en API Asterisk: HTTP ${res.status}`);
    }
    return await res.json();
  }

  public async hangupChannel(channel?: string, exten?: string) {
    const result = await this.callLinode('hangup', {
      channel: channel || '',
      exten: exten || '101',
    });
    this.notifyEnded(exten || '101');
    setTimeout(() => this.pollStatus().catch(() => {}), 500);
    return result;
  }

  public async setQueuePause(exten: string, paused: boolean) {
    const result = await this.callLinode('pause', {
      exten,
      paused: paused ? '1' : '0',
    });
    setTimeout(() => this.pollStatus().catch(() => {}), 500);
    return result;
  }

  public async syncExtension(exten: string, name: string, secret?: string, queues: string[] = ['400', '500']) {
    return this.callLinode('sync_extension', {
      exten,
      name,
      secret: secret || '',
      queues: queues.join(','),
    });
  }

  public async deleteExtension(exten: string) {
    return this.callLinode('delete_extension', {
      exten,
    });
  }

  public async setDND(exten: string, enabled: boolean) {
    const result = await this.callLinode('dnd', {
      exten,
      enabled: enabled ? '1' : '0',
    });
    setTimeout(() => this.pollStatus().catch(() => {}), 500);
    return result;
  }

  public async spyExtension(supervisorExten: string, targetExten: string, mode: 'spy' | 'whisper' | 'barge' = 'spy') {
    return this.callLinode('spy', {
      supervisor: supervisorExten,
      target: targetExten,
      mode,
    });
  }

  public async getHolidays() {
    return this.callLinode('holidays', { sub: 'list' });
  }

  public async addHoliday(date: string, name: string) {
    return this.callLinode('holidays', { sub: 'add', date, name });
  }

  public async deleteHoliday(date: string) {
    return this.callLinode('holidays', { sub: 'delete', date });
  }

  public async seedHolidays() {
    return this.callLinode('holidays', { sub: 'seed' });
  }
  public async getStandbyConfig() {
    return this.callLinode('standby_config', { sub: 'get' });
  }

  public async setStandbyConfig(config: {
    phone1?: string;
    phone2?: string;
    consultant?: string;
    strategy?: string;
    timeout?: number;
    mode?: string;
    enabled?: boolean;
  }) {
    return this.callLinode('standby_config', {
      sub: 'save',
      phone1: config.phone1 || '',
      phone2: config.phone2 || '',
      consultant: config.consultant || '',
      strategy: config.strategy || 'simultaneous',
      timeout: config.timeout ?? 25,
      mode: config.mode || 'web_first',
      enabled: config.enabled !== false ? '1' : '0',
    });
  }

  public async outboundCall(phone: string, advisorExten: string = '101') {
    return this.callLinode('outbound_call', {
      phone,
      advisor: advisorExten,
    });
  }

  public async testStandbyCall(phone: string) {
    return this.callLinode('standby_config', { sub: 'test_call', phone });
  }
}


export const amiService = new AmiService();
