import { useState, useEffect } from 'react';
import { api } from '../api';

/**
 * Determina si en este momento estamos dentro del horario de soporte regular
 * Horario de soporte convencional (Hora Colombia / America/Bogota):
 * - Lunes a Viernes: 08:00 a 12:00 y 13:00 a 17:00
 * - Sábados: 09:00 a 12:00
 * - Fuera de este horario, festivos, almuerzo y domingos -> Guardia Standby
 */
export function isSupportConventionalTime(date = new Date()): boolean {
  try {
    const formatter = new Intl.DateTimeFormat('en-US', {
      timeZone: 'America/Bogota',
      hour12: false,
      weekday: 'short',
      hour: '2-digit',
      minute: '2-digit',
    });
    const parts = formatter.formatToParts(date);
    let weekday = '';
    let hour = 0;
    let minute = 0;
    for (const p of parts) {
      if (p.type === 'weekday') weekday = p.value;
      if (p.type === 'hour') hour = parseInt(p.value, 10);
      if (p.type === 'minute') minute = parseInt(p.value, 10);
    }
    const timeNum = hour * 100 + minute;

    // Lunes a Viernes (Mon, Tue, Wed, Thu, Fri)
    if (['Mon', 'Tue', 'Wed', 'Thu', 'Fri'].includes(weekday)) {
      if (timeNum >= 800 && timeNum < 1200) return true;
      if (timeNum >= 1300 && timeNum < 1700) return true;
      return false;
    }
    // Sábados (Sat)
    if (weekday === 'Sat') {
      if (timeNum >= 900 && timeNum < 1200) return true;
      return false;
    }
    // Domingos y festivos
    return false;
  } catch {
    const day = date.getDay();
    const hours = date.getHours();
    if (day >= 1 && day <= 5) {
      if (hours >= 8 && hours < 12) return true;
      if (hours >= 13 && hours < 17) return true;
    }
    if (day === 6 && hours >= 9 && hours < 12) return true;
    return false;
  }
}

export interface SupportScheduleInfo {
  isConventional: boolean;
  callLabel: string;
  callActionText: string;
  callBannerText: string;
  bannerTitle: string;
}

export function useSupportSchedule(): SupportScheduleInfo {
  const [isConventional, setIsConventional] = useState<boolean>(() => isSupportConventionalTime());

  useEffect(() => {
    let mounted = true;

    const checkSchedule = async () => {
      try {
        const res = await api.getTelephonyStatus();
        if (mounted && res?.schedule && typeof res.schedule.isConventional === 'boolean') {
          setIsConventional(res.schedule.isConventional);
          return;
        }
      } catch {
        // En caso de fallo de red, usamos el cálculo local confiable
      }
      if (mounted) {
        setIsConventional(isSupportConventionalTime());
      }
    };

    checkSchedule();
    const interval = setInterval(checkSchedule, 30000); // Actualiza cada 30 segundos
    return () => {
      mounted = false;
      clearInterval(interval);
    };
  }, []);

  return {
    isConventional,
    callLabel: isConventional ? 'Llamada a Soporte' : 'Llamada a Stand by',
    callActionText: isConventional ? 'Llamar a Soporte' : 'Llamar a Stand by',
    callBannerText: isConventional ? 'Llamar a Soporte' : 'Llamar a Stand by',
    bannerTitle: isConventional
      ? '¿Necesitas ayuda con el sistema? Llama a soporte'
      : '¿Urgencia en la clínica? Llama a la guardia stand by',
  };
}
