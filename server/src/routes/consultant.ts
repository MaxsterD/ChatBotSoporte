import { prisma } from '../db';
import { amiService } from '../telephony/amiService';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { ChatStatus } from '@prisma/client';
import { badRequest, forbidden } from '../lib/errors';
import { hashPassword } from '../lib/auth';
import { requireStaff, requireUser } from '../auth/routes';
import {
  addConsultantNote,
  closeChat,
  createConsultant,
  updateConsultant,
  deleteChat,
  getChatAnalysis,
  getConsultantChat,
  getQueue,
  getStats,
  listConsultantChats,
  listConsultants,
  listClients,
  releaseChat,
  sendConsultantMessage,
  takeChat,
  updateClientEnvironment,
} from '../chats/service';

function parse<T>(schema: z.ZodType<T>, value: unknown): T {
  const result = schema.safeParse(value);
  if (!result.success) throw badRequest('Revisa los datos enviados', result.error.flatten());
  return result.data;
}

const statusSchema = z.enum(['BOT', 'WAITING', 'ASSIGNED', 'CLOSED']).optional();

export async function consultantRoutes(app: FastifyInstance) {
  app.get('/consultant/chats', async (request) => {
    const user = requireStaff(request);
    const query = parse(
      z.object({
        status: statusSchema,
        q: z.string().trim().max(120).optional(),
        mine: z.coerce.boolean().optional(),
      }),
      request.query ?? {},
    );
    const chats = await listConsultantChats({
      status: query.status as ChatStatus | undefined,
      search: query.q,
      mine: query.mine,
      consultantId: user.id,
    });
    return { chats };
  });

  app.get('/consultant/queue', async (request) => {
    requireStaff(request);
    return { queue: await getQueue() };
  });

  app.get('/consultant/stats', async (request) => {
    const user = requireStaff(request);
    return getStats(user.id);
  });

  app.get('/consultant/chats/:id', async (request) => {
    requireStaff(request);
    const { id } = parse(z.object({ id: z.string().uuid() }), request.params);
    return getConsultantChat(id);
  });

  app.get('/consultant/chats/:id/analysis', async (request) => {
    requireStaff(request);
    const { id } = parse(z.object({ id: z.string().uuid() }), request.params);
    return { analysis: await getChatAnalysis(id) };
  });

  app.post('/consultant/chats/:id/take', async (request) => {
    const user = requireStaff(request);
    const { id } = parse(z.object({ id: z.string().uuid() }), request.params);
    return takeChat(id, user);
  });

  app.post('/consultant/chats/:id/messages', async (request, reply) => {
    const user = requireStaff(request);
    const { id } = parse(z.object({ id: z.string().uuid() }), request.params);
    const body = parse(
      z
        .object({
          content: z.string().trim().max(4000).default(''),
          imageUrl: z.string().trim().max(1000).optional().nullable(),
        })
        .refine((data) => data.content.length > 0 || Boolean(data.imageUrl), {
          message: 'Debes enviar un mensaje o una imagen adjunta',
        }),
      request.body,
    );
    const message = await sendConsultantMessage(id, user, body.content, body.imageUrl);
    return reply.code(201).send({ message });
  });

  app.post('/consultant/chats/:id/notes', async (request, reply) => {
    const user = requireStaff(request);
    const { id } = parse(z.object({ id: z.string().uuid() }), request.params);
    const body = parse(
      z.object({ content: z.string().trim().min(1).max(2000) }),
      request.body,
    );
    const note = await addConsultantNote(id, user, body.content);
    return reply.code(201).send({ note });
  });

  app.post('/consultant/chats/:id/release', async (request) => {
    const user = requireStaff(request);
    const { id } = parse(z.object({ id: z.string().uuid() }), request.params);
    return releaseChat(id, user);
  });

  app.post('/consultant/chats/:id/close', async (request) => {
    const user = requireStaff(request);
    const { id } = parse(z.object({ id: z.string().uuid() }), request.params);
    await closeChat(id, user);
    return { ok: true };
  });

  app.get('/consultant/users', async (request) => {
    const user = requireStaff(request);
    if (user.role !== 'ADMIN') throw forbidden('Solo un administrador puede listar usuarios internos');
    return { users: await listConsultants() };
  });

  app.post('/consultant/users', async (request, reply) => {
    const user = requireStaff(request);
    if (user.role !== 'ADMIN') throw forbidden('Solo un administrador puede crear consultores');

    const body = parse(
      z.object({
        name: z.string().trim().min(2).max(80),
        email: z.string().trim().email(),
        password: z.string().min(8).max(120),
        role: z.enum(['CONSULTOR', 'ADMIN']).default('CONSULTOR'),
        sipExtension: z.string().trim().max(10).optional().nullable(),
        sipPassword: z.string().trim().max(80).optional().nullable(),
        sipQueues: z.array(z.string()).or(z.string()).optional().nullable(),
      }),
      request.body,
    );

    let queuesStr = '400,500';
    if (body.sipQueues !== undefined && body.sipQueues !== null) {
      queuesStr = Array.isArray(body.sipQueues) ? body.sipQueues.join(',') : body.sipQueues;
    }

    const created = await createConsultant({
      name: body.name,
      email: body.email.toLowerCase(),
      passwordHash: await hashPassword(body.password),
      role: body.role,
      sipExtension: body.sipExtension || null,
      sipPassword: body.sipPassword || null,
      sipQueues: queuesStr || null,
    });

    if (created.sipExtension) {
      try {
        const queuesArr = (queuesStr || '400,500').split(',').map((q: string) => q.trim()).filter(Boolean);
        await amiService.syncExtension(created.sipExtension, created.name, created.sipPassword || '', queuesArr);
      } catch (err: any) {
        request.log.error(err, 'Failed to sync extension to PBX on create');
      }
    }

    return reply.code(201).send({
      user: {
        id: created.id,
        name: created.name,
        email: created.email,
        role: created.role,
        sipExtension: created.sipExtension,
        sipPassword: created.sipPassword,
        sipQueues: created.sipQueues,
      },
    });
  });

  app.patch<{ Params: { id: string } }>('/consultant/users/:id', async (request, reply) => {
    const user = requireStaff(request);
    if (user.role !== 'ADMIN') throw forbidden('Solo un administrador puede editar usuarios internos');

    const { id } = request.params;
    const body = parse(
      z.object({
        name: z.string().trim().min(2).max(80).optional(),
        email: z.string().trim().email().optional(),
        password: z.string().min(8).max(120).optional(),
        role: z.enum(['CONSULTOR', 'ADMIN']).optional(),
        active: z.boolean().optional(),
        sipExtension: z.string().trim().max(10).optional().nullable(),
        sipPassword: z.string().trim().max(80).optional().nullable(),
        sipQueues: z.array(z.string()).or(z.string()).optional().nullable(),
      }),
      request.body,
    );

    const oldUser = await prisma.user.findUnique({ where: { id } });

    let queuesStr: string | undefined = undefined;
    if (body.sipQueues !== undefined && body.sipQueues !== null) {
      queuesStr = Array.isArray(body.sipQueues) ? body.sipQueues.join(',') : body.sipQueues;
    }

    const updated = await updateConsultant(id, {
      ...(body.name ? { name: body.name } : {}),
      ...(body.email ? { email: body.email.toLowerCase() } : {}),
      ...(body.password ? { passwordHash: await hashPassword(body.password) } : {}),
      ...(body.role ? { role: body.role } : {}),
      ...(body.active !== undefined ? { active: body.active } : {}),
      ...(body.sipExtension !== undefined ? { sipExtension: body.sipExtension } : {}),
      ...(body.sipPassword !== undefined ? { sipPassword: body.sipPassword } : {}),
      ...(queuesStr !== undefined ? { sipQueues: queuesStr } : {}),
    });

    if (updated.sipExtension) {
      try {
        const queuesArr = (updated.sipQueues || '400,500').split(',').map((q: string) => q.trim()).filter(Boolean);
        await amiService.syncExtension(updated.sipExtension, updated.name, updated.sipPassword || '', queuesArr);
      } catch (err: any) {
        request.log.error(err, 'Failed to sync extension to PBX on update');
      }
    } else if (oldUser?.sipExtension && !updated.sipExtension) {
      try {
        await amiService.deleteExtension(oldUser.sipExtension);
      } catch (err: any) {
        request.log.error(err, 'Failed to delete extension from PBX');
      }
    }

    return reply.send({
      user: {
        id: updated.id,
        name: updated.name,
        email: updated.email,
        role: updated.role,
        active: updated.active,
        sipExtension: updated.sipExtension,
        sipPassword: updated.sipPassword,
        sipQueues: updated.sipQueues,
      },
    });
  });

  // Listar clientes registrados en la app móvil (Exclusivo ADMIN)
  app.get('/consultant/clients', async (request) => {
    const user = requireStaff(request);
    if (user.role !== 'ADMIN') throw forbidden('Solo un administrador puede ver los clientes');
    const query = parse(
      z.object({
        q: z.string().trim().max(100).optional(),
        environmentId: z.string().trim().optional(),
      }),
      request.query ?? {},
    );
    return { clients: await listClients({ search: query.q, environmentId: query.environmentId }) };
  });

  // Asignar o cambiar entorno de un cliente móvil (Exclusivo ADMIN)
  app.put('/consultant/clients/:id/environment', async (request) => {
    const user = requireStaff(request);
    if (user.role !== 'ADMIN') throw forbidden('Solo un administrador puede asignar entornos');

    const { id } = parse(z.object({ id: z.string().uuid() }), request.params);
    const body = parse(
      z.object({ environmentId: z.string().uuid().nullable() }),
      request.body,
    );

    return { user: await updateClientEnvironment(id, body.environmentId) };
  });

  // Eliminar un chat de cliente y sincronizar agy CLI (Exclusivo Staff)
  app.delete('/consultant/chats/:id', async (request) => {
    const user = requireStaff(request);
    const { id } = parse(z.object({ id: z.string().uuid() }), request.params);
    return deleteChat(id, user.id, user.role);
  });
}
