import { Link, useRouterState } from "@tanstack/react-router";
import { House, ShoppingBag, Coffee, MapPin, User, Bell } from "lucide-react";
import { useSessionUser } from "@/lib/session";
import { useUnreadCount } from "@/lib/notifications";
import { useRedeemPendingInvite } from "@/lib/invites";

const ESPRESSO = "#1C0A00";
const CRIMSON = "#A8001C";
const BG = "#FFFCF8";
const BORDER = "#E8DDD4";
const INACTIVE = "#999999";

const TABS = [
  { to: "/", label: "Home", Icon: House },
  { to: "/products", label: "Products", Icon: ShoppingBag },
  { to: "/tea", label: "Tea", Icon: Coffee },
  { to: "/clinics", label: "Clinics", Icon: MapPin },
  { to: "/skin-profile", label: "Profile", Icon: User },
] as const;

export default function DesktopNav() {
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const { userId } = useSessionUser();
  const unread = useUnreadCount(userId);
  useRedeemPendingInvite(userId);

  return (
    <header
      className="hidden md:flex sticky top-0 z-50 items-center justify-between px-8 py-3"
      style={{ background: BG, borderBottom: `0.5px solid ${BORDER}` }}
    >
      <div className="flex items-center gap-10">
        <Link to="/" style={{ textDecoration: "none", lineHeight: 1 }}>
          <span style={{ fontFamily: "'Playfair Display', serif", fontStyle: "italic", fontWeight: 700, fontSize: 22, color: ESPRESSO }}>Skin</span>
          <span style={{ fontFamily: "'Playfair Display', serif", fontStyle: "italic", fontWeight: 700, fontSize: 22, color: CRIMSON }}>tea</span>
        </Link>
        <nav className="flex items-center gap-7">
          {TABS.map(({ to, label }) => {
            const active = to === "/" ? pathname === "/" : pathname === to || pathname.startsWith(to + "/");
            return (
              <Link
                key={to}
                to={to}
                style={{
                  textDecoration: "none",
                  fontSize: 13,
                  fontWeight: active ? 700 : 500,
                  color: active ? ESPRESSO : INACTIVE,
                  paddingBottom: 4,
                  borderBottom: active ? `2px solid ${CRIMSON}` : "2px solid transparent",
                }}
              >
                {label}
              </Link>
            );
          })}
        </nav>
      </div>
      <div className="flex items-center gap-4" style={{ color: ESPRESSO }}>
        <Link to="/notifications" aria-label={(unread ?? 0) > 0 ? "Notifications, new" : "Notifications"} style={{ position: "relative", display: "inline-flex", width: 44, height: 44, alignItems: "center", justifyContent: "center", color: ESPRESSO }}>
          <Bell size={18} />
          {(unread ?? 0) > 0 && <span style={{ position: "absolute", top: 10, right: 11, width: 8, height: 8, borderRadius: 999, background: "#A8001C" }} />}
        </Link>
      </div>
    </header>
  );
}
