import { useState } from 'react';
import { useSession } from '../context/SessionContext';
import { useTheme } from '../context/ThemeContext';
import { StandbyCallModal } from '../components/StandbyCallModal';

type Mode = 'login' | 'register';

const DEMO_ACCOUNTS = [
  { label: 'Clínica San Rafael', email: 'cliente@sismasalud.demo' },
  { label: 'IPS Salud Total', email: 'cliente2@sismasalud.demo' },
];

export function LoginPage() {
  const { login, register } = useSession();
  const { isDark, toggleTheme } = useTheme();

  const [mode, setMode] = useState<Mode>('login');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('cliente@sismasalud.demo');
  const [password, setPassword] = useState('demo1234');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [callModalOpen, setCallModalOpen] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const cleanEmail = email.trim().toLowerCase();
    if (!cleanEmail.includes('@')) {
      setError('Escribe un correo electrónico válido.');
      return;
    }
    if (password.length < 6) {
      setError('La contraseña debe tener al menos 6 caracteres.');
      return;
    }
    if (mode === 'register' && name.trim().length < 2) {
      setError('Escribe tu nombre o el de tu clínica/IPS.');
      return;
    }

    setLoading(true);
    try {
      if (mode === 'login') {
        await login(cleanEmail, password);
      } else {
        await register(name, cleanEmail, password);
      }
    } catch (err: any) {
      setError(err?.message || 'Error al iniciar sesión.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-full flex flex-col justify-between bg-gradient-to-b from-slate-50 to-slate-100 dark:from-[#07101b] dark:to-[#0d1b2a] px-4 py-6 sm:py-10 transition-colors">
      <StandbyCallModal isOpen={callModalOpen} onClose={() => setCallModalOpen(false)} />

      {/* Barra superior con tema */}
      <div className="w-full max-w-md mx-auto flex items-center justify-between">
        <div className="flex items-center gap-2">
          <img src="/sisma.png" alt="Sisma" className="h-8 object-contain" />
          <span className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            Soporte Clínico
          </span>
        </div>
        <button
          type="button"
          onClick={toggleTheme}
          className="flex h-9 w-9 items-center justify-center rounded-xl bg-white dark:bg-[#16253b] border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 shadow-sm cursor-pointer"
          title="Cambiar tema claro / oscuro"
        >
          {isDark ? '☀️' : '🌙'}
        </button>
      </div>

      {/* Contenedor Principal */}
      <div className="w-full max-w-md mx-auto my-auto py-4">
        <div className="rounded-3xl bg-white dark:bg-[#142236] border border-slate-200/80 dark:border-[#1d314d] p-6 sm:p-8 shadow-xl shadow-slate-200/50 dark:shadow-none">
          {/* Logo y Encabezado */}
          <div className="text-center mb-6">
            <img
              src="/sismasalud.png"
              alt="SismaSalud"
              className="h-10 mx-auto object-contain mb-3"
            />
            <h1 className="text-xl font-bold text-slate-900 dark:text-white">
              {mode === 'login' ? 'Centro de Asistencia' : 'Registro de Cliente'}
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              Atención técnica directa para usuarios de clínicas e IPS
            </p>
          </div>

          {/* BOTÓN PROMINENTE DE LLAMADA STANDBY */}
          <div className="mb-6">
            <button
              type="button"
              onClick={() => setCallModalOpen(true)}
              className="w-full flex items-center justify-between p-3.5 rounded-2xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white shadow-lg shadow-emerald-900/20 active:scale-98 transition cursor-pointer border border-emerald-400/20"
            >
              <div className="flex items-center gap-3">
                <span className="flex h-10 w-10 items-center justify-center rounded-full bg-white/20 text-xl animate-bounce">
                  📞
                </span>
                <div className="text-left">
                  <div className="text-sm font-bold leading-tight">¿Tienes una Urgencia?</div>
                  <div className="text-[11px] text-emerald-100 font-medium">Llamar a Soporte Standby</div>
                </div>
              </div>
              <span className="text-xs font-semibold bg-white/25 px-2.5 py-1 rounded-full uppercase tracking-wider">
                Llamar
              </span>
            </button>
          </div>

          {/* Selector Login / Registro */}
          <div className="flex rounded-xl bg-slate-100 dark:bg-[#0a131f] p-1 mb-5">
            <button
              type="button"
              onClick={() => { setMode('login'); setError(null); }}
              className={`flex-1 py-2 text-xs font-bold rounded-lg transition ${
                mode === 'login'
                  ? 'bg-white dark:bg-[#1a2c47] text-slate-900 dark:text-white shadow-sm'
                  : 'text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
              }`}
            >
              Iniciar Sesión
            </button>
            <button
              type="button"
              onClick={() => { setMode('register'); setError(null); }}
              className={`flex-1 py-2 text-xs font-bold rounded-lg transition ${
                mode === 'register'
                  ? 'bg-white dark:bg-[#1a2c47] text-slate-900 dark:text-white shadow-sm'
                  : 'text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
              }`}
            >
              Crear Cuenta
            </button>
          </div>

          {error && (
            <div className="mb-4 rounded-xl bg-rose-500/10 border border-rose-500/20 p-3 text-xs text-rose-600 dark:text-rose-400 font-medium">
              ⚠️ {error}
            </div>
          )}

          {/* Formulario */}
          <form onSubmit={handleSubmit} className="space-y-4">
            {mode === 'register' && (
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Nombre Completo / Institución
                </label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Ej: Clínica Los Andes"
                  className="w-full rounded-xl border border-slate-200 dark:border-[#223854] bg-slate-50 dark:bg-[#0c1624] px-3.5 py-2.5 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#06a1b9]"
                />
              </div>
            )}

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Correo Institucional
              </label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="usuario@clinica.com"
                className="w-full rounded-xl border border-slate-200 dark:border-[#223854] bg-slate-50 dark:bg-[#0c1624] px-3.5 py-2.5 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#06a1b9]"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Contraseña
              </label>
              <input
                type="password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                className="w-full rounded-xl border border-slate-200 dark:border-[#223854] bg-slate-50 dark:bg-[#0c1624] px-3.5 py-2.5 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#06a1b9]"
              />
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#002b49] via-[#06a1b9] to-[#00838f] text-white font-bold py-3 px-4 shadow-lg active:scale-98 transition disabled:opacity-50 text-sm cursor-pointer"
            >
              {loading ? (
                <span>Cargando...</span>
              ) : mode === 'login' ? (
                <span>Ingresar al Portal</span>
              ) : (
                <span>Registrarme</span>
              )}
            </button>
          </form>

          {/* Accesos Demo */}
          {mode === 'login' && (
            <div className="mt-5 pt-4 border-t border-slate-100 dark:border-[#1c2f48]">
              <div className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider mb-2 text-center">
                Accesos de Demostración
              </div>
              <div className="flex flex-wrap gap-2 justify-center">
                {DEMO_ACCOUNTS.map((acc) => (
                  <button
                    key={acc.email}
                    type="button"
                    onClick={() => {
                      setEmail(acc.email);
                      setPassword('demo1234');
                      setError(null);
                    }}
                    className="px-2.5 py-1.5 rounded-lg text-xs font-medium bg-slate-100 dark:bg-[#0c1624] hover:bg-slate-200 dark:hover:bg-[#1a2d48] text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-[#223854] transition cursor-pointer"
                  >
                    🏢 {acc.label}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Pie de página */}
      <div className="w-full max-w-md mx-auto text-center text-[11px] text-slate-400 dark:text-slate-500">
        SismaSalud Soporte Web · Compatible con iOS, Android y PC
      </div>
    </div>
  );
}
