"use client";
import { useId, useState } from "react";
import type {coverSpec} from "../lib/cover";

type Spec=ReturnType<typeof coverSpec>;
const colors={
  vision:["#c6f6ef","#168a99"], network:["#dfd9ff","#6140dc"],
  social:["#ffdacf","#e85270"],data:["#c8ebff","#2563eb"],
  web:["#d3e2ff","#4554cf"],art:["#ffe0f2","#c13c95"],
  robot:["#ffebbf","#e07725"],media:["#ffd9e7","#c63a71"],brief:["#e0dbff","#7255d6"]
};

export function MissionCover({spec}:{spec:Spec}) {
  const [failed,setFailed]=useState("");
  const id=useId().replace(/[^a-z0-9]/gi,"");
  const {theme,seed,url}=spec;
  const [pale,ink]=colors[theme], dark="#202345", gold="#ffbd43";
  const g="url(#"+id+"g)";
  const card=<rect x="-126" y="-82" width="252" height="164" rx="18" fill="white" stroke={ink} strokeWidth="3"/>;
  const screen=<>{card}<path d="M-124 -50H124" stroke={pale} strokeWidth="3"/>{[0,1,2].map(i=><circle key={i} cx={-105+i*15} cy="-66" r="4" fill={[ink,gold,pale][i]}/>)}</>;
  return <div className="mission-cover" aria-hidden="true">
    <svg viewBox="0 0 960 280" preserveAspectRatio="xMidYMid slice" width="100%" height="100%">
      <defs>
        <linearGradient id={id+"g"} x2="1" y2="1"><stop stopColor={ink}/><stop offset="1" stopColor={dark}/></linearGradient>
        <linearGradient id={id+"bg"} x2="1" y2=".6"><stop stopColor={pale}/><stop offset=".52" stopColor="#fffaf6"/><stop offset="1" stopColor={pale}/></linearGradient>
        <pattern id={id+"dots"} width="22" height="22" patternUnits="userSpaceOnUse"><circle cx="4" cy="4" r="1.5" fill={ink} opacity=".22"/></pattern>
      </defs>
      <rect width="960" height="280" fill={"url(#"+id+"bg)"}/>
      <rect width="960" height="280" fill={"url(#"+id+"dots)"}/>
      <circle cx={175+seed%95} cy="308" r="210" fill={pale}/>
      <circle cx={760-seed%60} cy="-44" r="169" fill={pale}/>
      {Array.from({length:8},(_,i)=><path key={i} d={`M-20 ${90+i*10} C200 -120 270 400 496 181 S750 ${70+i*18} 980 ${160+i*13}`} stroke={ink} opacity=".18" strokeWidth="2" fill="none"/>)}
      <g transform="translate(480 140)" strokeLinecap="round" strokeLinejoin="round">
        <ellipse cy="99" rx="150" ry="13" fill={ink} opacity=".12"/>
        <circle r="125" fill={pale} opacity=".75"/>
        <g transform={`rotate(${seed%13-6})`}>
          {theme==="network" && <>
            {Array.from({length:9},(_,i)=><g key={i} transform={`rotate(${i*40})`}>
              <path d="M0 0L100 0L77 64Z" stroke={ink} strokeWidth="3" fill="none"/>
              <circle cx="100" r={i%3===0?17:12} fill={[gold,ink,"white"][i%3]} stroke={dark} strokeWidth="3"/>
            </g>)}
            <circle r="50" fill={g}/><path d="M0-34 Q5-4 33 0 Q5 5 0 34 Q-5 5-33 0 Q-5-4 0-34" fill="white"/>
          </>}
          {theme==="data" && <>{screen}{[0,1,2,3,4,5].map(i=>{
            const h=25+((seed>>i)&15)+i*9;
            return <rect key={i} x={-100+i*35} y={61-h} width="23" height={h} rx="5" fill={i===5?gold:ink} opacity={.45+i*.11}/>;
          })}<path d="M-104 10L-50 -16L-17 -8L33 -34L60 -29L98 -56M78-56H98V-36" fill="none" stroke={dark} strokeWidth="6"/></>}
          {theme==="web" && <>{screen}<path d="M-44-18L-84 12L-44 43M44-18L84 12L44 43M13-27L-13 51" stroke={ink} fill="none" strokeWidth="12"/><path d="M95 32L109 99L123 79L148 71Z" fill={gold} stroke={dark} strokeWidth="4"/></>}
          {theme==="vision" && <><rect x="-79" y="-95" width="91" height="41" rx="10" fill={dark}/><rect x="-124" y="-71" width="248" height="153" rx="28" fill={g}/>{[70,58,43,25].map((r,i)=><circle key={r} r={r} fill={["white",dark,ink,dark][i]}/>)}<circle cx="-14" cy="-15" r="10" fill="white"/><circle cx="91" cy="-44" r="8" fill={gold}/></>}
          {theme==="social" && <><path d="M-89 19L-68 86H-32L-49 18" fill={dark}/><rect x="-130" y="-35" width="95" height="75" rx="27" fill={gold}/><path d="M-64-36L65-89V91L-64 39Z" fill="white" stroke={dark} strokeWidth="4"/><ellipse cx="66" rx="32" ry="93" fill={ink}/><ellipse cx="70" rx="18" ry="66" fill={dark}/><path d="M114-42L133-63M123 0H153M114 42L133 63" stroke={ink} strokeWidth="10"/></>}
          {theme==="art" && <>{card}{[0,1,2].map(i=><circle key={i} cx={i*53-53} cy={i===1?-15:12} r="46" fill={[ink,gold,"#5987ff"][i]} opacity=".8"/>)}</>}
          {theme==="robot" && <><path d="M0-48V-96" stroke={dark} strokeWidth="9"/><circle cy="-99" r="12" fill={ink}/><rect x="-121" y="-24" width="242" height="60" rx="20" fill={gold}/><rect x="-100" y="-65" width="200" height="155" rx="50" fill="white" stroke={dark} strokeWidth="5"/><rect x="-80" y="-39" width="160" height="76" rx="34" fill={dark}/>{[-34,34].map(x=><rect key={x} x={x-8} y="-18" width="16" height="34" rx="8" fill={gold}/>)}<path d="M-20 56Q0 74 20 56" stroke={ink} strokeWidth="6" fill="none"/></>}
          {theme==="media" && <><rect x="-129" y="-78" width="258" height="156" rx="30" fill={g}/><path d="M-25-46L50 0L-25 46Z" fill="white"/><path d="M-99 61H10" stroke={gold} strokeWidth="6"/></>}
          {theme==="brief" && <>{card}<path d="M-86-33H28M-86 0H63M-86 33H12" stroke={pale} strokeWidth="14"/><circle cx="86" cy="39" r="47" fill={ink}/><path d="M65 39L80 53L107 23" fill="none" stroke="white" strokeWidth="8"/></>}
        </g>
        {[-1,1].map((sign,i)=><g key={sign} transform={`translate(${sign*(164+seed%29)} ${sign*(42+seed%36)})`}><path d="M0-24Q4-4 24 0Q4 4 0 24Q-4 4-24 0Q-4-4 0-24" fill={i?gold:ink}/></g>)}
      </g>
    </svg>
    {url && failed!==url && (
      // eslint-disable-next-line @next/next/no-img-element
      <img src={url} alt="" loading="lazy" draggable={false} referrerPolicy="no-referrer" onError={()=>setFailed(url)}/>
    )}
  </div>;
}
