import { useEffect, useRef } from 'react';
import { useAuth } from '../contexts/AuthContext';
import {
  getFundingAccountsWithTrend,
  getRecentEntrySealStatus,
  getRecentSharesForMe,
  getTodayBriefingAckStatus,
} from '../lib/api';
import { localIsoDate } from '../lib/calendar';
import { getNotificationPermission, sendDesktopNotification } from '../lib/desktopNotifications';
import { RISK_LOCK_DANGER_PCT } from '../lib/risk';

const NOTIFICATION_POLL_MS = 90 * 1000;

type NotifiedState = {
  unsealed: boolean;
  briefing: boolean;
  lastShareId: string | null;
  riskAccountIds: Set<string>;
};

/**
 * Notificaciones de escritorio con la pestaña/navegador abierto (aunque esté
 * en segundo plano) — sin Service Worker ni push real, que hoy no existen en
 * este repo. Relee, cada NOTIFICATION_POLL_MS, los mismos datos que ya
 * calcula MainLayout (más el riesgo de cuentas y el análisis post-sesión) y
 * dispara `sendDesktopNotification` SOLO en la transición "antes no / ahora
 * sí" — nunca en cada poll mientras la condición se sostiene.
 */
export function useDesktopNotifications() {
  const { user } = useAuth();
  const notifiedRef = useRef<NotifiedState>({
    unsealed: false,
    briefing: false,
    lastShareId: null,
    riskAccountIds: new Set(),
  });
  const firstTickRef = useRef(true);

  useEffect(() => {
    if (!user) return;
    let cancelled = false;

    const check = async () => {
      // Sin permiso no se puede mostrar ninguna notificación: no tiene sentido
      // consultar la base cada 90 s (auditoría R3). El primer chequeo con
      // permiso solo toma la foto inicial, igual que al abrir la app.
      if (getNotificationPermission() !== 'granted') return;

      const today = localIsoDate(new Date());
      const isFirstTick = firstTickRef.current;
      const state = notifiedRef.current;

      // Las cuatro consultas en paralelo (antes, una detrás de otra). Un fallo
      // puntual de red en una no debe romper las demás: allSettled.
      const [sealResult, briefingResult, sharesResult, accountsResult] = await Promise.allSettled([
        getRecentEntrySealStatus(user.id, today),
        getTodayBriefingAckStatus(user.id, today),
        getRecentSharesForMe(user.id, 1),
        getFundingAccountsWithTrend(user.id),
      ]);
      if (cancelled) return;

      if (sealResult.status === 'fulfilled') {
        const sealStatus = sealResult.value;
        const unsealed = Boolean(sealStatus && !sealStatus.sealed);
        if (unsealed && !state.unsealed && !isFirstTick) {
          sendDesktopNotification('Journal sin sellar', 'Tenés un journal pendiente de sellar.', 'unsealed-journal');
        }
        state.unsealed = unsealed;
      }

      if (briefingResult.status === 'fulfilled') {
        const briefingStatus = briefingResult.value;
        const briefingUnread = briefingStatus.exists && !briefingStatus.acknowledged;
        if (briefingUnread && !state.briefing && !isFirstTick) {
          sendDesktopNotification('Tu briefing de hoy está listo', 'Omega ya preparó tu briefing pre-sesión.', 'briefing-ready');
        }
        state.briefing = briefingUnread;
      }

      if (sharesResult.status === 'fulfilled') {
        const latest = sharesResult.value[0] ?? null;
        if (latest && latest.id !== state.lastShareId) {
          if (!isFirstTick && state.lastShareId !== null) {
            sendDesktopNotification(
              'Journal compartido',
              `${latest.fromLabel} te compartió su journal.`,
              `share-${latest.id}`,
            );
          }
          state.lastShareId = latest.id;
        } else if (latest && state.lastShareId === null && isFirstTick) {
          state.lastShareId = latest.id;
        }
      }

      if (accountsResult.status === 'fulfilled') {
        const accounts = accountsResult.value;
        const nowAtRisk = new Set(
          accounts.filter((account) => account.dangerPct >= RISK_LOCK_DANGER_PCT).map((account) => account.id),
        );
        if (!isFirstTick) {
          for (const account of accounts) {
            if (nowAtRisk.has(account.id) && !state.riskAccountIds.has(account.id)) {
              sendDesktopNotification(
                'Cuenta en riesgo',
                `Tu cuenta ${account.accountName} está en riesgo — reduce tu exposición.`,
                `risk-${account.id}`,
              );
            }
          }
        }
        state.riskAccountIds = nowAtRisk;
      }

      firstTickRef.current = false;
    };

    check();
    const interval = setInterval(check, NOTIFICATION_POLL_MS);
    return () => {
      cancelled = true;
      clearInterval(interval);
    };
  }, [user]);
}
