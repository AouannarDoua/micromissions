"use client";

import { useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import Link, { FormActivity } from "./Activity";
import { signOut } from "@/app/actions";
import type { Role } from "@/lib/types";
import "./mobile-menu.css";

const icons = {
  menu:"M3 5h18M3 12h18M3 19h18",
  close:"M6 6l12 12M18 6 6 18",
  home:"M3 10l9-7 9 7v11h-6v-8H9v8H3z",
  profile:"M16 8a4 4 0 1 1-8 0 4 4 0 0 1 8 0ZM4 21a8 7 0 0 1 16 0",
  challenge:"M14 2 4 14h7l-1 8 10-12h-7z",
  reels:"M3 4h18v16H3zM3 9h18M7 4l3 5M14 4l3 5M10 12l5 2.5-5 2.5z",
  privacy:"M12 2 4 5v6q0 7 8 11 8-4 8-11V5zM9 12l2 2 4-5",
  credits:"M2 5h20v14H2zM2 10h20M6 15h3",
  exit:"M10 4H4v16h6M9 12h12m-5-5 5 5-5 5",
};
function Icon({name}:{name:keyof typeof icons}) {
  return <svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d={icons[name]}/></svg>;
}

export function MobileMenu({role,name,home}:{role?:Role;name?:string;home:string}) {
  const dialog=useRef<HTMLDialogElement>(null);
  const start=useRef<{x:number;y:number}|null>(null);
  const [open,setOpen]=useState(false);
  const path=usePathname();
  function close(){ dialog.current?.close(); }
  useEffect(()=>{ close(); },[path]);
  useEffect(()=>{
    const wide=matchMedia("(min-width: 768px)");
    wide.addEventListener("change",close);
    return ()=>wide.removeEventListener("change",close);
  },[]);
  function row(href:string,label:string,icon:keyof typeof icons){
    return <Link href={href} onClick={close} aria-current={path===href?"page":undefined}><Icon name={icon}/>{label}</Link>;
  }
  return <>
    <button type="button" className="mm-trigger" aria-controls="mm-menu" aria-label="Ouvrir le menu" aria-expanded={open} aria-haspopup="dialog"
      onClick={e=>{
        e.currentTarget.closest("header")?.querySelector("details.bell")?.removeAttribute("open");
        dialog.current?.showModal();
        setOpen(true);
      }}><Icon name="menu"/></button>
    <dialog id="mm-menu" ref={dialog} aria-label="Menu principal" onClose={()=>setOpen(false)}
      onClick={e=>{if(e.target===e.currentTarget) close();}}
      onPointerDown={e=>{if(e.isPrimary) start.current={x:e.clientX,y:e.clientY};}}
      onPointerCancel={()=>{start.current=null;}}
      onPointerUp={e=>{
        const from=start.current;
        start.current=null;
        if(from && from.x-e.clientX>Math.max(65,Math.abs(from.y-e.clientY)*1.5)) close();
      }}>
      <div className="mm-panel">
        <div className="mm-identity">
          <span aria-hidden="true">{name?.trim().slice(0,1).toUpperCase() || "M"}</span>
          <div><strong>{name || "MicroMissions"}</strong><small>{role==="etudiant"?"Étudiant":role==="entreprise"?"Entreprise":role==="admin"?"Administration":"Bienvenue"}</small></div>
          <button type="button" aria-label="Fermer le menu" onClick={close}><Icon name="close"/></button>
        </div>
        <nav aria-label="Navigation mobile">
          {row(home,role?"Mon espace":"Accueil","home")}
          {role==="etudiant" && <>{row("/etudiant/defis","Défis","challenge")}{row("/etudiant/reels","Reels","reels")}</>}
          {role==="entreprise" && row("/entreprise/credits","Mes crédits","credits")}
          {role && role!=="admin" && row("/profil","Profil","profile")}
          {role==="etudiant" && row("/etudiant/consentement","Confidentialité","privacy")}
          {!role && <>{row("/login","Connexion","profile")}{row("/signup","Créer un compte","exit")}</>}
        </nav>
        {role && <form action={signOut} onSubmit={close}><button type="submit"><Icon name="exit"/>Déconnexion</button><FormActivity/></form>}
      </div>
    </dialog>
  </>;
}
