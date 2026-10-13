import { useState, useEffect, useCallback } from 'react';
import { subscribeTicket, getTicketById, fetchTicketById } from '../firebase/tickets';

/**
 * Hook to manage real-time synchronization for a single ticket.
 * - Subscribes via Firestore onSnapshot so status changes (assigned, accepted, in progress, completed)
 *   update the screen in real-time.
 * - Fast initial render using cache or paramTicket.
 */
export default function useTicketDetail(idOrCode, initialTicket = null) {
  const [ticket, setTicket] = useState(
    initialTicket || (idOrCode ? getTicketById(idOrCode) : null) || null
  );
  const [loading, setLoading] = useState(!initialTicket && !getTicketById(idOrCode) && Boolean(idOrCode));
  const [error, setError] = useState(null);

  useEffect(() => {
    if (!idOrCode) {
      if (initialTicket) setTicket(initialTicket);
      setLoading(false);
      return;
    }

    // If initial ticket provided and matches, initialize state
    if (initialTicket && (initialTicket.id === idOrCode || initialTicket.code === idOrCode)) {
      setTicket(initialTicket);
    }

    const unsubscribe = subscribeTicket(
      idOrCode,
      (remoteTicket) => {
        if (remoteTicket) {
          setTicket(remoteTicket);
        } else if (initialTicket) {
          setTicket(initialTicket);
        }
        setLoading(false);
      },
      (err) => {
        setError(err);
        setLoading(false);
      }
    );

    return () => {
      unsubscribe();
    };
  }, [idOrCode, initialTicket?.id, initialTicket?.code]);

  const refresh = useCallback(async () => {
    if (!idOrCode) return null;
    try {
      const data = await fetchTicketById(idOrCode);
      if (data) setTicket(data);
      return data;
    } catch (err) {
      setError(err);
      return null;
    }
  }, [idOrCode]);

  return { ticket, loading, error, refresh };
}

