import { BellRing, Video, X } from 'lucide-react';
import './DoorbellBanner.css';

interface DoorbellBannerProps {
  /** Label of the doorbell zone that rang (e.g. "Portillon"). */
  label: string;
  /** Shown only when the zone has a camera to open. */
  onViewLive?: () => void;
  onDismiss: () => void;
}

/**
 * Non-blocking ring notice: it never covers the scene or the alarm keypad, and
 * the live view opens only when someone asks for it.
 */
export default function DoorbellBanner({ label, onViewLive, onDismiss }: DoorbellBannerProps) {
  return (
    <div className="doorbell-banner" role="status" aria-live="assertive">
      <span className="doorbell-banner-icon" aria-hidden="true">
        <BellRing size={18} />
      </span>
      <span className="doorbell-banner-text">
        <span className="doorbell-banner-title">Doorbell</span>
        <span className="doorbell-banner-label">{label}</span>
      </span>
      {onViewLive && (
        <button type="button" className="doorbell-banner-live" onClick={onViewLive}>
          <Video size={15} />
          View live
        </button>
      )}
      <button type="button" className="doorbell-banner-close" onClick={onDismiss} aria-label="Dismiss">
        <X size={16} />
      </button>
    </div>
  );
}
