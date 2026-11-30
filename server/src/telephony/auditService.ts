import { prisma } from '../db';
import { getIo } from '../realtime/io';

export interface AuditEventItem {
  at: string;
  type: 'INITIATED' | 'RINGING' | 'ANSWERED' | 'REJECTED' | 'ABANDONED' | 'ENDED';
  actor: string;
  details: string;
}

class TelephonyAuditService {
  private activeCallAuditId: string | null = null;

  /**
   * Registra cuando un cliente presiona "Iniciar Llamada" desde el portal de soporte.
   */
  public async recordCallInitiated(data: {
    callId?: string;
    name?: string;
    clinic?: string;
    phone?: string;
    email?: string;
    clientId?: string;
  }) {
    const clientName = (data.name || 'Cliente Standby').trim();
    const clientClinic = (data.clinic || '').trim() || null;
    const clientPhone = (data.phone || '').trim() || null;
    const clientEmail = (data.email || '').trim() || null;

    const initialEvents: AuditEventItem[] = [
      {
        at: new Date().toISOString(),
        type: 'INITIATED',
        actor: clientName,
        details: `Llamada iniciada desde el portal web${clientClinic ? ` • Entidad: ${clientClinic}` : ''}${clientPhone ? ` • Tel: ${clientPhone}` : ''}`,
      },
    ];

    const log = await prisma.callAuditLog.create({
      data: {
        callId: data.callId || `call-${Date.now()}`,
        clientName,
        clientClinic,
        clientPhone,
        clientEmail,
        clientId: data.clientId || null,
        status: 'IN_QUEUE',
        startedAt: new Date(),
        events: initialEvents as any,
      },
    });

    this.activeCallAuditId = log.id;
    getIo()?.emit('telephony:audit_update', { type: 'NEW_CALL', call: log });
    return log;
  }

  /**
   * Registra cuando la central Asterisk timbra en una extensión de asesor.
   */
  public async recordCallRinging(data: { exten: string; advisorName?: string }) {
    const log = await this.getActiveOrLatestQueueLog();
    if (!log) return null;

    const events = (Array.isArray(log.events) ? log.events : []) as unknown as AuditEventItem[];
    // Evitar duplicar eventos de timbrado continuos
    const lastEvent = events[events.length - 1];
    if (lastEvent && lastEvent.type === 'RINGING' && lastEvent.actor.includes(data.exten)) {
      return log;
    }

    const newEvent: AuditEventItem = {
      at: new Date().toISOString(),
      type: 'RINGING',
      actor: data.advisorName ? `${data.advisorName} (Ext. ${data.exten})` : `Ext. ${data.exten}`,
      details: `Timbrando en la extensión ${data.exten}`,
    };
    events.push(newEvent);

    const updated = await prisma.callAuditLog.update({
      where: { id: log.id },
      data: {
        advisorExten: data.exten,
        advisorName: data.advisorName || log.advisorName,
        events: events as any,
      },
    });

    getIo()?.emit('telephony:audit_update', { type: 'RINGING', call: updated });
    return updated;
  }

  /**
   * Registra cuando un asesor responde la llamada.
   */
  public async recordCallAnswered(data: {
    exten?: string;
    advisorName?: string;
    advisorId?: string;
  }) {
    const log = await this.getActiveOrLatestQueueLog();
    if (!log) return null;

    const answeredAt = new Date();
    const waitTimeSec = Math.max(0, Math.round((answeredAt.getTime() - log.startedAt.getTime()) / 1000));
    const events = (Array.isArray(log.events) ? log.events : []) as unknown as AuditEventItem[];

    const advisorDisplay = data.advisorName
      ? `${data.advisorName} (Ext. ${data.exten || '101'})`
      : `Ext. ${data.exten || '101'}`;

    events.push({
      at: answeredAt.toISOString(),
      type: 'ANSWERED',
      actor: advisorDisplay,
      details: `Asesor contestó la llamada tras ${waitTimeSec} segundos de espera en cola`,
    });

    const updated = await prisma.callAuditLog.update({
      where: { id: log.id },
      data: {
        status: 'ANSWERED',
        advisorName: data.advisorName || log.advisorName || 'Soporte1',
        advisorExten: data.exten || log.advisorExten || '101',
        advisorId: data.advisorId || log.advisorId,
        answeredAt,
        waitTimeSec,
        events: events as any,
      },
    });

    getIo()?.emit('telephony:audit_update', { type: 'ANSWERED', call: updated });
    return updated;
  }

  /**
   * Registra cuando un asesor presiona el botón "Rechazar" en el Webphone.
   */
  public async recordCallRejected(data: {
    exten?: string;
    advisorName?: string;
    advisorId?: string;
  }) {
    const log = await this.getActiveOrLatestQueueLog();
    if (!log) return null;

    const endedAt = new Date();
    const waitTimeSec = Math.max(0, Math.round((endedAt.getTime() - log.startedAt.getTime()) / 1000));
    const events = (Array.isArray(log.events) ? log.events : []) as unknown as AuditEventItem[];

    const advisorDisplay = data.advisorName
      ? `${data.advisorName} (Ext. ${data.exten || '101'})`
      : `Ext. ${data.exten || '101'}`;

    events.push({
      at: endedAt.toISOString(),
      type: 'REJECTED',
      actor: advisorDisplay,
      details: `El asesor rechazó la llamada entrante tras ${waitTimeSec}s de timbrado`,
    });

    const updated = await prisma.callAuditLog.update({
      where: { id: log.id },
      data: {
        status: 'REJECTED',
        outcome: 'ADVISOR_REJECTED',
        advisorName: data.advisorName || log.advisorName || 'Soporte1',
        advisorExten: data.exten || log.advisorExten || '101',
        advisorId: data.advisorId || log.advisorId,
        endedAt,
        waitTimeSec,
        events: events as any,
      },
    });

    this.activeCallAuditId = null;
    getIo()?.emit('telephony:audit_update', { type: 'REJECTED', call: updated });
    return updated;
  }

  /**
   * Registra la finalización de una llamada (ya sea colgada por el cliente sin contestar o llamada atendida).
   */
  public async recordCallEnded(data: { reason?: string; exten?: string }) {
    const log = await this.getActiveOrLatestCallLog();
    if (!log) return null;

    const endedAt = new Date();
    const events = (Array.isArray(log.events) ? log.events : []) as unknown as AuditEventItem[];

    // 1. CASO: Nunca fue contestada (El cliente colgó mientras esperaba en cola o timeout)
    if (!log.answeredAt || log.status === 'IN_QUEUE') {
      const waitTimeSec = Math.max(0, Math.round((endedAt.getTime() - log.startedAt.getTime()) / 1000));
      events.push({
        at: endedAt.toISOString(),
        type: 'ABANDONED',
        actor: log.clientName,
        details: `Llamada no contestada: el cliente colgó tras esperar ${waitTimeSec} segundos en cola`,
      });

      const updated = await prisma.callAuditLog.update({
        where: { id: log.id },
        data: {
          status: 'MISSED',
          outcome: 'CLIENT_ABANDONED_NO_ANSWER',
          endedAt,
          waitTimeSec,
          events: events as any,
        },
      });

      this.activeCallAuditId = null;
      getIo()?.emit('telephony:audit_update', { type: 'MISSED', call: updated });
      return updated;
    }

    // 2. CASO: Fue contestada y completada
    const durationSec = Math.max(0, Math.round((endedAt.getTime() - log.answeredAt.getTime()) / 1000));
    const whoHungUp = data.reason === 'ADVISOR_HUNG_UP' ? (log.advisorName || 'Asesor') : log.clientName;

    events.push({
      at: endedAt.toISOString(),
      type: 'ENDED',
      actor: whoHungUp,
      details: `Llamada finalizada tras ${durationSec} segundos de conversación activa`,
    });

    const updated = await prisma.callAuditLog.update({
      where: { id: log.id },
      data: {
        status: 'COMPLETED',
        outcome: data.reason || 'COMPLETED_NORMAL',
        endedAt,
        durationSec,
        events: events as any,
      },
    });

    this.activeCallAuditId = null;
    getIo()?.emit('telephony:audit_update', { type: 'COMPLETED', call: updated });
    return updated;
  }

  /**
   * Obtiene el listado de llamadas con filtros y métricas consolidadas.
   */
  public async getAuditLogs(filters: {
    status?: string;
    search?: string;
    dateFrom?: string;
    dateTo?: string;
    limit?: number;
    offset?: number;
  }) {
    const where: any = {};

    if (filters.status && filters.status !== 'ALL') {
      if (filters.status === 'ANSWERED') {
        where.status = { in: ['ANSWERED', 'COMPLETED'] };
      } else {
        where.status = filters.status;
      }
    }

    if (filters.search) {
      const q = filters.search.trim();
      where.OR = [
        { clientName: { contains: q, mode: 'insensitive' } },
        { clientClinic: { contains: q, mode: 'insensitive' } },
        { clientPhone: { contains: q, mode: 'insensitive' } },
        { advisorName: { contains: q, mode: 'insensitive' } },
        { advisorExten: { contains: q, mode: 'insensitive' } },
      ];
    }

    if (filters.dateFrom || filters.dateTo) {
      where.createdAt = {};
      if (filters.dateFrom) where.createdAt.gte = new Date(filters.dateFrom);
      if (filters.dateTo) where.createdAt.lte = new Date(filters.dateTo);
    }

    const [calls, totalCount, allCallsForMetrics] = await Promise.all([
      prisma.callAuditLog.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        take: filters.limit ?? 50,
        skip: filters.offset ?? 0,
      }),
      prisma.callAuditLog.count({ where }),
      prisma.callAuditLog.findMany({
        where: filters.dateFrom || filters.dateTo ? { createdAt: where.createdAt } : {},
        select: {
          status: true,
          waitTimeSec: true,
          durationSec: true,
        },
      }),
    ]);

    // Cálculo de métricas
    const totalCalls = allCallsForMetrics.length;
    let completedCalls = 0;
    let rejectedCalls = 0;
    let missedCalls = 0;
    let inQueueCalls = 0;
    let totalWaitTime = 0;
    let totalDuration = 0;

    for (const c of allCallsForMetrics) {
      if (c.status === 'COMPLETED' || c.status === 'ANSWERED') {
        completedCalls++;
        totalDuration += c.durationSec || 0;
      } else if (c.status === 'REJECTED') {
        rejectedCalls++;
      } else if (c.status === 'MISSED') {
        missedCalls++;
      } else if (c.status === 'IN_QUEUE') {
        inQueueCalls++;
      }
      totalWaitTime += c.waitTimeSec || 0;
    }

    const answerRatePercent = totalCalls > 0 ? Math.round((completedCalls / totalCalls) * 100) : 100;
    const avgWaitTimeSec = totalCalls > 0 ? Math.round(totalWaitTime / totalCalls) : 0;
    const avgDurationSec = completedCalls > 0 ? Math.round(totalDuration / completedCalls) : 0;

    return {
      calls,
      totalCount,
      metrics: {
        totalCalls,
        completedCalls,
        rejectedCalls,
        missedCalls,
        inQueueCalls,
        answerRatePercent,
        avgWaitTimeSec,
        avgDurationSec,
      },
    };
  }

  private async getActiveOrLatestQueueLog() {
    if (this.activeCallAuditId) {
      const log = await prisma.callAuditLog.findUnique({ where: { id: this.activeCallAuditId } });
      if (log && (log.status === 'IN_QUEUE' || log.status === 'ANSWERED')) return log;
    }
    // Buscar la última llamada activa en cola o contestada en los últimos 30 minutos
    return await prisma.callAuditLog.findFirst({
      where: {
        status: { in: ['IN_QUEUE', 'ANSWERED'] },
        createdAt: { gte: new Date(Date.now() - 30 * 60 * 1000) },
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  private async getActiveOrLatestCallLog() {
    if (this.activeCallAuditId) {
      const log = await prisma.callAuditLog.findUnique({ where: { id: this.activeCallAuditId } });
      if (log) return log;
    }
    return await prisma.callAuditLog.findFirst({
      where: {
        createdAt: { gte: new Date(Date.now() - 30 * 60 * 1000) },
      },
      orderBy: { createdAt: 'desc' },
    });
  }
}

export const telephonyAuditService = new TelephonyAuditService();
