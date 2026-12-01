import { useState } from 'react';
import { CALLS_ONLY_MODE, getSavedCredentials } from '../api';
import { useSession } from '../context/SessionContext';
import { useTheme } from '../context/ThemeContext';

type Mode = 'login' | 'register';

const DEMO_ACCOUNTS = [
  { label: 'Clínica San Rafael', email: 'cliente@sismasalud.demo' },
  { label: 'IPS Salud Total', email: 'cliente2@sismasalud.demo' },
];

export function LoginPage() {
  const { login, register } = useSession();
  const { isDark, toggleTheme } = useTheme();
  const savedCreds = getSavedCredentials();

  const [mode, setMode] = useState<Mode>('login');
  const [name, setName] = useState(savedCreds?.name || '');
  const [phone, setPhone] = useState(savedCreds?.phone || '');
  const [email, setEmail] = useState(
    savedCreds?.email ?? (CALLS_ONLY_MODE ? '' : 'cliente@sismasalud.demo')
  );
  const [password, setPassword] = useState(
    savedCreds?.password ?? (CALLS_ONLY_MODE ? '' : 'demo1234')
  );
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const cleanEmail = email.trim().toLowerCase();
    const cleanPhone = phone.trim();
    const phoneDigits = cleanPhone.replace(/[^0-9]/g, '');

    if (!cleanEmail.includes('@')) {
      setError('Escribe un correo electrónico válido.');
      return;
    }
    if (password.length < 6) {
      setError('La contraseña debe tener al menos 6 caracteres.');
      return;
    }
    if (mode === 'register') {
      if (name.trim().length < 2) {
        setError('Escribe tu nombre completo o el de tu clínica/IPS.');
        return;
      }
      if (phoneDigits.length < 7) {
        setError('Ingresa un número de teléfono válido (mínimo 7 dígitos).');
        return;
      }
    }

    setLoading(true);
    try {
      if (mode === 'login') {
        await login(cleanEmail, password);
      } else {
        await register(name.trim(), cleanEmail, cleanPhone, password);
      }
    } catch (err: any) {
      setError(err?.message || 'Error al iniciar sesión.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-full flex flex-col justify-between bg-gradient-to-b from-slate-50 to-slate-100 dark:from-[#07101b] dark:to-[#0d1b2a] px-4 py-6 sm:py-10 transition-colors">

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
              {CALLS_ONLY_MODE
                ? 'Atención telefónica directa para usuarios de clínicas e IPS'
                : 'Atención técnica directa para usuarios de clínicas e IPS'}
            </p>
          </div>

          {/* Selector Login / Registro */}
          <div className="flex rounded-xl bg-slate-100 dark:bg-[#0a131f] p-1 mb-5">
            <button
              type="button"
              onClick={() => { setMode('login'); setError(null); }}
              className={`flex-1 py-2 text-xs font-bold rounded-lg transition cursor-pointer ${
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
              className={`flex-1 py-2 text-xs font-bold rounded-lg transition cursor-pointer ${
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
              <>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Nombre Completo / Institución
                  </label>
                  <input
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Ej: Juan Pérez · Clínica Los Andes"
                    className="w-full rounded-xl border border-slate-200 dark:border-[#223854] bg-slate-50 dark:bg-[#0c1624] px-3.5 py-2.5 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#06a1b9]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Teléfono / Celular
                  </label>
                  <input
                    type="tel"
                    required
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="Ej: 3001234567"
                    className="w-full rounded-xl border border-slate-200 dark:border-[#223854] bg-slate-50 dark:bg-[#0c1624] px-3.5 py-2.5 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#06a1b9]"
                  />
                </div>
              </>
            )}

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Correo Electrónico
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
                minLength={6}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Mínimo 6 caracteres"
                className="w-full rounded-xl border border-slate-200 dark:border-[#223854] bg-slate-50 dark:bg-[#0c1624] px-3.5 py-2.5 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#06a1b9]"
              />
            </div>

            {mode === 'login' && savedCreds?.email && (
              <div className="text-[11px] text-emerald-600 dark:text-emerald-400 font-medium flex items-center gap-1.5">
                <span>✓</span>
                <span>Credenciales guardadas en este navegador listas para ingresar.</span>
              </div>
            )}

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
                <span>Registrarme e Ingresar</span>
              )}
            </button>
          </form>

          {/* Accesos Demo (solo fuera de modo preproducción solo-llamadas) */}
          {!CALLS_ONLY_MODE && mode === 'login' && (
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
