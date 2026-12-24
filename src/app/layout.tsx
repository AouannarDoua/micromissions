import { MobileMenu } from "@/components/MobileMenu";
import { FormActivity, ActivityProvider } from "@/components/Activity";
import type { Metadata } from "next";
import Link from "@/components/Activity";
import "./globals.css";
import { getSession, homeFor } from "@/lib/auth";
import { signOut } from "@/app/actions";
import { LiveRefresh } from "@/components/LiveRefresh";
import { NotificationBell } from "@/components/NotificationBell";

export const metadata: Metadata = {
  title: "MicroMissions",
  description: "Le talent étudiant, au service des PME marocaines.",
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const session = await getSession().catch(() => null);
  return (
    <html lang="fr">
      <head>
        {/* eslint-disable-next-line @next/next/no-page-custom-font */}
        <link
          rel="stylesheet"
          href="https://fonts.googleapis.com/css2?family=Bricolage+Grotesque:opsz,wght@12..96,600;12..96,700&family=Figtree:wght@400;500;600;700&family=JetBrains+Mono:wght@400;500&display=swap"
        />
      </head>
      <body>
        <ActivityProvider>
        <header className="sticky top-0 z-10 border-b" style={{ background: "var(--surface)", borderColor: "var(--line)" }}>
          <div className="mm-header wrap flex flex-wrap items-center gap-4 py-4">
            <MobileMenu role={session?.role} name={session?.full_name} home={session ? homeFor(session.role) : "/"} />
            <Link href={session ? homeFor(session.role) : "/"} className="mr-auto flex items-baseline gap-3">
              <b style={{ fontFamily: "var(--display)", fontSize: "1.45rem", letterSpacing: "-0.04em" }}>
                micro<span style={{ color: "var(--teal)" }}>missions</span>
              </b>
              <span className="small muted hidden sm:inline">Le talent étudiant, au service des PME</span>
            </Link>
            {session ? (
              <nav className="flex flex-wrap items-center gap-2">
                <Link className="btn ghost sm" href={homeFor(session.role)}>Mon espace</Link>
                {session.role === "entreprise" && <Link className="btn teal sm" href="/entreprise/credits">Mes crédits</Link>}
                {session.role === "etudiant" && <Link className="btn ghost sm" href="/etudiant/defis">Défis</Link>}
                {session.role === "etudiant" && <Link className="btn ghost sm" href="/etudiant/reels">Reels</Link>}
                <NotificationBell userId={session.id} />
                {session.role !== "admin" && <Link className="btn ghost sm" href="/profil">Profil</Link>}
                <form action={signOut}>
                  <button className="btn ghost sm" type="submit">Déconnexion</button>
                <FormActivity /></form>
              </nav>
            ) : (
              <nav className="flex gap-2">
                <Link className="btn ghost sm" href="/login">Connexion</Link>
                <Link className="btn sm" href="/signup">Créer un compte</Link>
              </nav>
            )}
          </div>
        </header>
        {session && <LiveRefresh />}
        <main className="wrap grid gap-6 py-6 pb-16">{children}</main>
        </ActivityProvider>
      </body>
    </html>
  );
}
