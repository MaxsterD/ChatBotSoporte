import { useState, type FormEvent } from 'react';
import { useApiData } from '../hooks/useApiData';
import { api } from '../lib/api';
import { initials } from '../lib/format';
import type { User, Role } from '../lib/types';

export function TeamPage() {
  const { data, loading } = useApiData<{ users: User[] }>('/consultant/users', { users: [] });
  const [users, setUsers] = useState<User[] | null>(null);

  // Formulario nuevo usuario
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState<Role>('CONSULTOR');
  const [sipExtension, setSipExtension] = useState('');
  const [sipPassword, setSipPassword] = useState('');
  const [sipQueues, setSipQueues] = useState<string[]>(['400', '500']);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  // Modal editar usuario / extensión
  const [editingUser, setEditingUser] = useState<User | null>(null);
  const [editName, setEditName] = useState('');
  const [editRole, setEditRole] = useState<Role>('CONSULTOR');
  const [editSipExtension, setEditSipExtension] = useState('');
  const [editSipPassword, setEditSipPassword] = useState('');
  const [editSipQueues, setEditSipQueues] = useState<string[]>(['400', '500']);
  const [editSaving, setEditSaving] = useState(false);
  const [editError, setEditError] = useState<string | null>(null);

  const list = users ?? data.users;

  function parseQueues(qStr?: string | null): string[] {
    if (!qStr) return ['400', '500'];
    const parts = qStr.split(',').map((s) => s.trim()).filter(Boolean);
    return parts.length > 0 ? parts : ['400', '500'];
  }

  function openEditModal(u: User) {
    setEditingUser(u);
    setEditName(u.name);
    setEditRole(u.role);
    setEditSipExtension(u.sipExtension || '');
    setEditSipPassword(u.sipPassword || '');
    setEditSipQueues(parseQueues(u.sipQueues));
    setEditError(null);
  }

  function toggleQueue(queues: string[], setQueues: (val: string[]) => void, queueId: string) {
    if (queues.includes(queueId)) {
      setQueues(queues.filter((q) => q !== queueId));
    } else {
      setQueues([...queues, queueId]);
    }
  }

  async function handleSaveEdit(e: FormEvent) {
    e.preventDefault();
    if (!editingUser) return;
    setEditSaving(true);
    setEditError(null);
    try {
      const res = await api<{ user: User }>(`/consultant/users/${editingUser.id}`, {
        method: 'PATCH',
        body: {
          name: editName,
          role: editRole,
          sipExtension: editSipExtension.trim() || null,
          sipPassword: editSipPassword.trim() || null,
          sipQueues: editSipQueues.length > 0 ? editSipQueues.join(',') : '',
        },
      });

      setUsers(list.map((u) => (u.id === editingUser.id ? { ...u, ...res.user } : u)));
      setEditingUser(null);
      setMessage(`Usuario y extensión de ${editName} actualizados correctamente en la PBX.`);
      setTimeout(() => setMessage(null), 4000);
    } catch (caught) {
      setEditError(caught instanceof Error ? caught.message : 'No se pudo actualizar el usuario');
    } finally {
      setEditSaving(false);
    }
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    setSaving(true);
    setError(null);
    setMessage(null);
    try {
      const created = await api<{ user: User }>('/consultant/users', {
        method: 'POST',
        body: {
          name,
          email,
          password,
          role,
          sipExtension: sipExtension.trim() || null,
          sipPassword: sipPassword.trim() || null,
          sipQueues: sipQueues.length > 0 ? sipQueues.join(',') : '',
        },
      });
      setUsers([...list, { ...created.user, createdAt: new Date().toISOString() }]);
      setName('');
      setEmail('');
      setPassword('');
      setSipExtension('');
      setSipPassword('');
      setSipQueues(['400', '500']);
      setMessage('Consultor y extensión aprovisionados en la PBX exitosamente.');
      setTimeout(() => setMessage(null), 4000);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'No se pudo crear el consultor');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-y-auto bg-slate-50 dark:bg-[#0a131f] transition-colors">
      {/* MODAL PARA ASIGNAR / EDITAR EXTENSIÓN */}
      {editingUser && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
          <div className="w-full max-w-md rounded-2xl bg-white dark:bg-[#001d32] border border-slate-200 dark:border-[#06a1b9]/40 p-6 shadow-2xl">
            <h3 className="font-bold text-base text-slate-900 dark:text-white flex items-center gap-2">
              <span>☎️</span>
              Asignar Extensión PBX a {editingUser.name}
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              Configura qué extensión de la central telefónica usará este usuario y en cuáles colas de atención contestará.
            </p>

            <form onSubmit={handleSaveEdit} className="mt-4 space-y-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Nombre:
                </label>
                <input
                  required
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-slate-900 px-3 py-2 text-xs text-slate-900 dark:text-white outline-none focus:border-[#06a1b9]"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Rol:
                  </label>
                  <select
                    value={editRole}
                    onChange={(e) => setEditRole(e.target.value as Role)}
                    className="w-full rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-slate-900 px-3 py-2 text-xs text-slate-900 dark:text-white outline-none focus:border-[#06a1b9]"
                  >
                    <option value="CONSULTOR">CONSULTOR</option>
                    <option value="ADMIN">ADMIN</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Extensión SIP:
                  </label>
                  <input
                    value={editSipExtension}
                    onChange={(e) => setEditSipExtension(e.target.value)}
                    placeholder="Ej: 101, 102, 103"
                    className="w-full rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-slate-900 px-3 py-2 text-xs text-slate-900 dark:text-white outline-none focus:border-[#06a1b9]"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Contraseña SIP (Opcional):
                </label>
                <input
                  type="password"
                  value={editSipPassword}
                  onChange={(e) => setEditSipPassword(e.target.value)}
                  placeholder="Se genera una automáticamente si se deja vacío"
                  className="w-full rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-slate-900 px-3 py-2 text-xs text-slate-900 dark:text-white outline-none focus:border-[#06a1b9]"
                />
              </div>

              {/* Colas de atención para la extensión */}
              <div className="rounded-xl border border-slate-200 dark:border-[#1c2f48] bg-slate-50/50 dark:bg-[#0c1827] p-3">
                <label className="block text-[11px] font-bold text-[#06a1b9] dark:text-[#80deea] mb-2">
                  🎧 Colas de Atención Telefónica:
                </label>
                <div className="flex flex-col gap-2">
                  <label className="flex items-start gap-2.5 cursor-pointer text-xs text-slate-700 dark:text-slate-300 select-none">
                    <input
                      type="checkbox"
                      checked={editSipQueues.includes('400')}
                      onChange={() => toggleQueue(editSipQueues, setEditSipQueues, '400')}
                      className="mt-0.5 rounded border-slate-300 text-[#06a1b9] focus:ring-[#06a1b9]"
                    />
                    <div>
                      <span className="font-semibold text-sky-600 dark:text-sky-400">Cola 400: Soporte Convencional</span>
                      <p className="text-[10px] text-slate-500 dark:text-slate-400">
                        L-V 8am-12pm y 1pm-5pm | Sábados 9am-12pm
                      </p>
                    </div>
                  </label>

                  <label className="flex items-start gap-2.5 cursor-pointer text-xs text-slate-700 dark:text-slate-300 select-none">
                    <input
                      type="checkbox"
                      checked={editSipQueues.includes('500')}
                      onChange={() => toggleQueue(editSipQueues, setEditSipQueues, '500')}
                      className="mt-0.5 rounded border-slate-300 text-[#06a1b9] focus:ring-[#06a1b9]"
                    />
                    <div>
                      <span className="font-semibold text-purple-600 dark:text-purple-400">Cola 500: Standby / Guardia</span>
                      <p className="text-[10px] text-slate-500 dark:text-slate-400">
                        Noches, Almuerzos, Fines de semana y Días Festivos
                      </p>
                    </div>
                  </label>
                </div>
              </div>

              {editError && <p className="text-xs text-rose-500 font-medium">{editError}</p>}

              <div className="mt-5 flex justify-end gap-2.5 pt-2 border-t border-slate-100 dark:border-white/10">
                <button
                  type="button"
                  onClick={() => setEditingUser(null)}
                  className="rounded-xl px-4 py-2 text-xs font-semibold text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-white/10 cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={editSaving}
                  className="rounded-xl bg-gradient-to-r from-[#06a1b9] to-[#0288d1] px-5 py-2 text-xs font-bold text-white shadow-md hover:brightness-110 disabled:opacity-50 cursor-pointer"
                >
                  {editSaving ? 'Guardando...' : 'Guardar Cambios'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <header className="border-b border-slate-200 dark:border-[#1c2f48] bg-white dark:bg-[#0e1927] px-5 py-4 transition-colors">
        <h1 className="text-lg font-bold text-slate-900 dark:text-[#b2ebf2]">Equipo de Soporte y Telefonía</h1>
        <p className="text-xs text-slate-500 dark:text-slate-400">
          Administra los consultores internos, aprovisiona sus extensiones PBX y asígnalos a las colas de atención.
        </p>
      </header>

      {message && (
        <div className="mx-5 mt-4 rounded-xl bg-emerald-500/10 border border-emerald-500/30 p-3 text-xs font-semibold text-emerald-700 dark:text-emerald-300 animate-fade-in">
          ✓ {message}
        </div>
      )}

      <div className="grid gap-5 p-5 lg:grid-cols-[1fr_380px]">
        {/* LISTADO DE USUARIOS INTERNOS */}
        <section className="rounded-2xl border border-slate-200 dark:border-[#1c2f48] border-t-3 border-t-[#06a1b9] dark:border-t-[#00ACC1] bg-white dark:bg-[#111d2e] shadow-sm">
          <header className="border-b border-slate-100 dark:border-[#1c2f48] px-4 py-3 flex items-center justify-between">
            <p className="text-[12px] font-bold text-[#002b49] dark:text-[#b2ebf2]">
              Usuarios internos ({list.length})
            </p>
            <span className="text-[11px] text-slate-400">Haz clic en ⚙️ para asignar extensión y colas</span>
          </header>
          {loading && list.length === 0 ? (
            <div className="space-y-2 p-4">
              {[0, 1, 2].map((index) => (
                <div key={index} className="h-12 animate-pulse rounded-lg bg-slate-100 dark:bg-[#16253b]" />
              ))}
            </div>
          ) : (
            <ul className="divide-y divide-slate-100 dark:divide-[#1c2f48]">
              {list.map((u) => {
                const assignedQueues = parseQueues(u.sipQueues);
                return (
                  <li key={u.id} className="flex items-center gap-3 px-4 py-3.5 hover:bg-slate-50 dark:hover:bg-white/5 transition">
                    <div className="flex h-9 w-9 items-center justify-center rounded-full bg-[#1d71b6]/15 dark:bg-[#06a1b9]/20 text-[11px] font-bold text-[#1d71b6] dark:text-[#80deea] border border-[#06a1b9]/30">
                      {initials(u.name)}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <p className="truncate text-[13px] font-semibold text-slate-800 dark:text-[#b2ebf2]">{u.name}</p>
                        <span className="rounded-full bg-slate-100 dark:bg-[#16253b] px-2 py-0.2 text-[9px] font-bold text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-white/10">
                          {u.role}
                        </span>
                      </div>
                      <p className="truncate text-[11px] text-slate-500 dark:text-slate-400">{u.email}</p>
                    </div>

                    {/* Estado de extensión PBX y Colas */}
                    <div className="flex items-center gap-2.5">
                      {u.sipExtension ? (
                        <div className="flex flex-col items-end gap-1">
                          <span className="flex items-center gap-1.5 rounded-full bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30 px-2.5 py-0.5 text-[11px] font-bold">
                            <span>☎️</span>
                            <span>Ext. {u.sipExtension}</span>
                          </span>
                          <div className="flex items-center gap-1">
                            {assignedQueues.includes('400') && (
                              <span
                                className="rounded bg-sky-500/10 text-sky-600 dark:text-sky-300 border border-sky-500/20 px-1.5 py-0.2 text-[9px] font-semibold"
                                title="Cola 400: Soporte Convencional"
                              >
                                Cola 400
                              </span>
                            )}
                            {assignedQueues.includes('500') && (
                              <span
                                className="rounded bg-purple-500/10 text-purple-600 dark:text-purple-300 border border-purple-500/20 px-1.5 py-0.2 text-[9px] font-semibold"
                                title="Cola 500: Standby / Guardia"
                              >
                                Cola 500
                              </span>
                            )}
                            {assignedQueues.length === 0 && (
                              <span className="rounded bg-amber-500/10 text-amber-600 dark:text-amber-300 px-1.5 py-0.2 text-[9px]">
                                Sin cola
                              </span>
                            )}
                          </div>
                        </div>
                      ) : (
                        <span className="rounded-full bg-slate-100 dark:bg-white/5 text-slate-400 dark:text-slate-500 px-2.5 py-0.5 text-[10px] italic">
                          Sin extensión
                        </span>
                      )}

                      <button
                        type="button"
                        onClick={() => openEditModal(u)}
                        className="rounded-lg p-1.5 text-slate-400 hover:text-white hover:bg-[#06a1b9]/20 transition cursor-pointer"
                        title="Editar usuario o asignar extensión y colas"
                      >
                        ⚙️
                      </button>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        {/* FORMULARIO NUEVO CONSULTOR */}
        <section className="h-fit rounded-2xl border border-slate-200 dark:border-[#1c2f48] bg-white dark:bg-[#111d2e] p-5 shadow-sm">
          <p className="text-[13px] font-bold text-slate-700 dark:text-[#b2ebf2]">Nuevo Miembro del Equipo</p>
          <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
            Crea el usuario y asígnale su extensión PBX y colas para que reciba llamadas desde el navegador.
          </p>
          <form onSubmit={submit} className="mt-4 space-y-3">
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                Nombre Completo:
              </label>
              <input
                required
                value={name}
                onChange={(event) => setName(event.target.value)}
                placeholder="Ej: Carlos Gómez"
                className="w-full rounded-xl border border-slate-200 dark:border-[#1c2f48] bg-white dark:bg-[#16253b] text-slate-800 dark:text-[#e0f7fa] placeholder-slate-400 px-3 py-2 text-xs outline-none focus:border-[#06a1b9]"
              />
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                Correo Electrónico:
              </label>
              <input
                required
                type="email"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                placeholder="correo@sismasalud.com"
                className="w-full rounded-xl border border-slate-200 dark:border-[#1c2f48] bg-white dark:bg-[#16253b] text-slate-800 dark:text-[#e0f7fa] placeholder-slate-400 px-3 py-2 text-xs outline-none focus:border-[#06a1b9]"
              />
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                  Contraseña Web:
                </label>
                <input
                  required
                  minLength={8}
                  type="password"
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  placeholder="Mínimo 8 caracteres"
                  className="w-full rounded-xl border border-slate-200 dark:border-[#1c2f48] bg-white dark:bg-[#16253b] text-slate-800 dark:text-[#e0f7fa] placeholder-slate-400 px-3 py-2 text-xs outline-none focus:border-[#06a1b9]"
                />
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                  Rol:
                </label>
                <select
                  value={role}
                  onChange={(e) => setRole(e.target.value as Role)}
                  className="w-full rounded-xl border border-slate-200 dark:border-[#1c2f48] bg-white dark:bg-[#16253b] text-slate-800 dark:text-[#e0f7fa] px-3 py-2 text-xs outline-none focus:border-[#06a1b9]"
                >
                  <option value="CONSULTOR">CONSULTOR</option>
                  <option value="ADMIN">ADMIN</option>
                </select>
              </div>
            </div>

            <div className="border-t border-slate-100 dark:border-white/10 pt-3 space-y-3">
              <span className="block text-[11px] font-bold text-[#06a1b9] dark:text-[#80deea]">
                ☎️ Configuración Telefónica PBX
              </span>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-[10px] text-slate-500 dark:text-slate-400 mb-1">
                    Extensión SIP:
                  </label>
                  <input
                    value={sipExtension}
                    onChange={(event) => setSipExtension(event.target.value)}
                    placeholder="Ej: 102"
                    className="w-full rounded-xl border border-slate-200 dark:border-[#1c2f48] bg-white dark:bg-[#16253b] text-slate-800 dark:text-[#e0f7fa] placeholder-slate-400 px-3 py-2 text-xs outline-none focus:border-[#06a1b9]"
                  />
                </div>

                <div>
                  <label className="block text-[10px] text-slate-500 dark:text-slate-400 mb-1">
                    Contraseña SIP:
                  </label>
                  <input
                    type="password"
                    value={sipPassword}
                    onChange={(event) => setSipPassword(event.target.value)}
                    placeholder="Opcional (auto)"
                    className="w-full rounded-xl border border-slate-200 dark:border-[#1c2f48] bg-white dark:bg-[#16253b] text-slate-800 dark:text-[#e0f7fa] placeholder-slate-400 px-3 py-2 text-xs outline-none focus:border-[#06a1b9]"
                  />
                </div>
              </div>

              {/* Colas de atención para el nuevo usuario */}
              <div className="rounded-xl border border-slate-200 dark:border-[#1c2f48] bg-slate-50/50 dark:bg-[#0c1827] p-2.5">
                <label className="block text-[10px] font-bold text-slate-600 dark:text-slate-300 mb-1.5">
                  Asignar a Colas de Atención:
                </label>
                <div className="flex flex-col gap-1.5">
                  <label className="flex items-center gap-2 cursor-pointer text-xs text-slate-700 dark:text-slate-300 select-none">
                    <input
                      type="checkbox"
                      checked={sipQueues.includes('400')}
                      onChange={() => toggleQueue(sipQueues, setSipQueues, '400')}
                      className="rounded border-slate-300 text-[#06a1b9] focus:ring-[#06a1b9]"
                    />
                    <span className="text-[11px]">🟢 <strong>Cola 400</strong> (Soporte Convencional)</span>
                  </label>

                  <label className="flex items-center gap-2 cursor-pointer text-xs text-slate-700 dark:text-slate-300 select-none">
                    <input
                      type="checkbox"
                      checked={sipQueues.includes('500')}
                      onChange={() => toggleQueue(sipQueues, setSipQueues, '500')}
                      className="rounded border-slate-300 text-[#06a1b9] focus:ring-[#06a1b9]"
                    />
                    <span className="text-[11px]">🌙 <strong>Cola 500</strong> (Standby / Guardia)</span>
                  </label>
                </div>
              </div>
            </div>

            {error && <p className="text-[11px] text-rose-600 dark:text-rose-400">{error}</p>}

            <button
              type="submit"
              disabled={saving}
              className="w-full mt-2 rounded-xl bg-gradient-to-r from-[#06a1b9] to-[#0288d1] px-3 py-2.5 text-xs font-bold text-white shadow-md hover:brightness-110 disabled:opacity-60 cursor-pointer"
            >
              {saving ? 'Guardando…' : 'Crear Usuario'}
            </button>
          </form>
        </section>
      </div>
    </div>
  );
}
