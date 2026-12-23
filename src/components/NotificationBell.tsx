import { FormActivity } from "@/components/Activity";
import { createClient } from "@/lib/supabase/server";
import { markAllNotificationsRead, openNotification } from "@/app/actions";

/** Cloche de notifications : badge des non lues + 8 dernières notifications. */
export async function NotificationBell({ userId }: { userId: string }) {
  const supabase = await createClient();
  const [{ data: items }, { count }] = await Promise.all([
    supabase.from("notifications").select("id, subject, link, read, created_at").eq("user_id", userId).order("created_at", { ascending: false }).limit(8),
    supabase.from("notifications").select("id", { count: "exact", head: true }).eq("user_id", userId).eq("read", false),
  ]);
  const unread = count ?? 0;

  return (
    <details className="bell">
      <summary className="btn ghost sm" aria-label={`Notifications${unread ? `, ${unread} non lue${unread > 1 ? "s" : ""}` : ""}`}>
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9" />
          <path d="M10.3 21a1.94 1.94 0 0 0 3.4 0" />
        </svg>
        {unread > 0 && <span className="bell-count">{unread > 9 ? "9+" : unread}</span>}
      </summary>
      <div className="bell-menu">
        <div className="flex items-center justify-between gap-2 px-3 py-2">
          <b className="small">Notifications</b>
          {unread > 0 && (
            <form action={markAllNotificationsRead}>
              <button className="small link" type="submit">Tout marquer comme lu</button>
            <FormActivity /></form>
          )}
        </div>
        {items?.length ? (
          <ul>
            {items.map((n) => (
              <li key={n.id}>
                <form action={openNotification}>
                  <input type="hidden" name="id" value={n.id} />
                  <button type="submit" className={`bell-item${n.read ? "" : " unread"}`}>
                    <span className="small">{n.subject}</span>
                    <span className="muted" style={{ fontSize: "0.72rem" }}>
                      {new Date(n.created_at).toLocaleString("fr-FR", { dateStyle: "short", timeStyle: "short" })}
                    </span>
                  </button>
                <FormActivity /></form>
              </li>
            ))}
          </ul>
        ) : (
          <p className="small muted px-3 pb-3">Aucune notification pour l&apos;instant.</p>
        )}
      </div>
    </details>
  );
}
