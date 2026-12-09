import { useStore } from '../hooks/useStore';
import { useServices } from './ServicesContext';

export function Notifications() {
  const { notifications } = useServices();
  const items = useStore(notifications.items);
  if (items.length === 0) return null;
  return (
    <div className="notifications-container">
      {items.map(n => (
        <div className="notification-card" key={n.id}>
          <p>{n.message}</p>
          <div className="notification-actions">
            <button className="btn-accept" onClick={n.onAccept}>Aceitar</button>
            <button className="btn-decline" onClick={n.onDecline}>Recusar</button>
          </div>
        </div>
      ))}
    </div>
  );
}
