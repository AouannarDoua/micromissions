"use client";

import { FormActivity } from "@/components/Activity";
import Link from "@/components/Activity";
import { useRef, useState } from "react";
import { signIn, signUp } from "@/app/actions";
import { Flash, type SearchParams } from "@/components/ui";

type Props = {
  initialSignup?: boolean;
  params: Awaited<SearchParams> & { role?: string };
};

export function AuthTicket({ initialSignup=false, params }: Props) {
  const [signup,setSignup]=useState(initialSignup);
  const [role,setRole]=useState(params.role==="entreprise"?"entreprise":"etudiant");
  const loginTitle=useRef<HTMLHeadingElement>(null);
  const signupTitle=useRef<HTMLHeadingElement>(null);

  function flip(showSignup:boolean) {
    setSignup(showSignup);
    requestAnimationFrame(()=>{
      const heading=showSignup?signupTitle:loginTitle;
      heading.current?.focus({preventScroll:true});
      window.scrollTo({top:0,behavior:"instant"});
    });
  }

  return (
    <section className="login-stage">
      <div className="ticket-camera">
        <div className="ticket-rotor" data-signup={signup}>
          <div className="login-ticket ticket-front" inert={signup} aria-hidden={signup}>
            <Link href="/" className="login-brand" aria-label="MicroMissions · Accueil">micro<span>missions</span></Link>
            <h1 ref={loginTitle} tabIndex={-1}>Bon retour !</h1>
            <p className="small muted">Connectez-vous à votre espace MicroMissions.</p>
            {!initialSignup && <Flash params={params} />}
            <form action={signIn} className="grid gap-3">
              <input type="hidden" name="next" value={params.next ?? ""} />
              <div>
                <label htmlFor="email">E-mail</label>
                <input id="email" name="email" type="email" required autoComplete="email" />
              </div>
              <div>
                <label htmlFor="password">Mot de passe</label>
                <input id="password" name="password" type="password" required autoComplete="current-password" />
              </div>
              <button className="btn" type="submit">Se connecter</button>
            <FormActivity /></form>
            <p className="small muted">
              Pas encore de compte ? <button type="button" className="flip-link" onClick={()=>flip(true)}>Créer un compte</button>
            </p>
          </div>
          <div className="login-ticket ticket-back" inert={!signup} aria-hidden={!signup}>
            <Link href="/" className="login-brand" aria-label="MicroMissions · Accueil">micro<span>missions</span></Link>
            <h1 ref={signupTitle} tabIndex={-1}>Créer un compte</h1>
            {initialSignup && <Flash params={params} />}
            <form action={signUp} className="grid gap-3">
              <fieldset className="grid grid-cols-2 gap-2">
                <legend className="small mb-1 font-semibold">Je suis</legend>
                {[
                  ["etudiant", "Étudiant·e"],
                  ["entreprise", "Entreprise"],
                ].map(([v, l]) => (
                  <label key={v} className="role-choice" style={{ fontWeight: 500 }}>
                    <span className="flex items-center gap-2">
                      <input type="radio" name="role" value={v} checked={role === v} onChange={()=>setRole(v)} /> {l}
                    </span>
                  </label>
                ))}
              </fieldset>
              <div>
                <label htmlFor="full_name">Nom complet</label>
                <input id="full_name" name="full_name" type="text" required maxLength={120} />
              </div>
              <div hidden={role!=="entreprise"}>
                <label htmlFor="company_name">Nom de l&apos;entreprise</label>
                <input id="company_name" disabled={role!=="entreprise"} required={role==="entreprise"} name="company_name" type="text" maxLength={120} />
              </div>
              <div>
                <label htmlFor="signup-email">E-mail</label>
                <input id="signup-email" name="email" type="email" required autoComplete="email" />
              </div>
              <div>
                <label htmlFor="signup-password">Mot de passe (8 caractères minimum)</label>
                <input id="signup-password" name="password" type="password" required minLength={8} autoComplete="new-password" />
              </div>
              <label className="small flex items-start gap-2" style={{ fontWeight: 400 }}>
                <input type="checkbox" name="consent" required className="mt-1" />
                J&apos;accepte que MicroMissions traite mes données pour faire fonctionner la plateforme (loi 09-08). Je peux demander leur
                suppression à tout moment.
              </label>
              <button className="btn" type="submit">Créer mon compte</button>
            <FormActivity /></form>
            <p className="small muted">
              Déjà inscrit ? <button type="button" className="flip-link" onClick={()=>flip(false)}>Se connecter</button>
            </p>
          </div>
        </div>
      </div>
    </section>
  );
}
