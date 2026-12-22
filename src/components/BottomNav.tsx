import { Link, useRouterState } from "@tanstack/react-router";
import { House, ShoppingBag, Coffee, MapPin, User } from "lucide-react";
import { useSessionUser } from "@/lib/session";
import { useUnreadCount } from "@/lib/notifications";
import { useRedeemPendingInvite } from "@/lib/invites";

const ACTIVE_TEXT = "#1C0A00";
const ACTIVE_DOT = "#A8001C";
const INACTIVE = "#CCCCCC";
const BG = "#FFFCF8";
const BORDER = "#E8DDD4";

const TABS = [
  { to: "/", label: "Home", Icon: House },
  { to: "/products", label: "Products", Icon: ShoppingBag },
  { to: "/tea", label: "Tea", Icon: Coffee },
  { to: "/clinics", label: "Clinics", Icon: MapPin },
  { to: "/skin-profile", label: "Profile", Icon: User },
] as const;

export default function BottomNav() {
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const { userId } = useSessionUser();
  const unread = useUnreadCount(userId);
  useRedeemPendingInvite(userId);

  return (
    <nav
      className="fixed bottom-0 left-0 right-0 z-50 md:hidden"
      style={{ background: BG, borderTop: `0.5px solid ${BORDER}` }}
    >
      <div className="mx-auto flex max-w-md items-center justify-between px-4 py-2">
        {TABS.map(({ to, label, Icon }) => {
          const active = to === "/" ? pathname === "/" : pathname === to || pathname.startsWith(to + "/");
          const color = active ? ACTIVE_TEXT : INACTIVE;
          return (
            <Link
              key={to}
              to={to}
              className="flex flex-1 flex-col items-center gap-0.5 py-1"
              style={{ color, textDecoration: "none" }}
            >
              <span style={{ position: "relative", display: "inline-flex" }}>
                <Icon size={20} />
                {to === "/skin-profile" && (unread ?? 0) > 0 && (
                  <span aria-label="New notifications" style={{ position: "absolute", top: -2, right: -4, width: 8, height: 8, borderRadius: 999, background: ACTIVE_DOT, border: `1.5px solid ${BG}` }} />
                )}
              </span>
              <span className="text-[10px] font-medium">{label}</span>
              <span
                style={{
                  width: 4,
                  height: 4,
                  borderRadius: 999,
                  marginTop: 2,
                  background: active ? ACTIVE_DOT : "transparent",
                }}
              />
            </Link>
          );
        })}
      </div>
    </nav>
  );
}