import { useId } from "react";
import { Backpack, MessageCircle, Sparkles } from "lucide-react";
import "./robotConversation.css";

function Robot({ prefix, claimant = false }: { prefix: string; claimant?: boolean }) {
  const tone = `${prefix}-${claimant ? "lavender" : "orange"}`;
  return <g transform={`translate(${claimant ? 246 : 42}, 96)`}>
    <g className={`robot-bob${claimant ? " robot-bob--claimant" : ""}`}>
      <g transform={`rotate(${claimant ? 5 : -5}, 52, 90)`}>
        {/* Hands sit behind the rounded torso. */}
        <g transform="translate(5, 83)"><g className={claimant ? "robot-wave" : "robot-resting-arm"}>
          <rect x="0" y="0" width="17" height="47" rx="9" fill={`url(#${tone})`} />
          <circle cx="9" cy="44" r="10" fill={`url(#${prefix}-shell)`} />
        </g></g>
        <g transform="translate(83, 83)"><g className={!claimant ? "robot-wave" : "robot-resting-arm"}>
          <rect x="0" y="0" width="17" height="47" rx="9" fill={`url(#${tone})`} />
          <circle cx="9" cy="44" r="10" fill={`url(#${prefix}-shell)`} />
        </g></g>
        <rect x="28" y="138" width="20" height="29" rx="10" fill={`url(#${tone})`} />
        <rect x="63" y="138" width="20" height="29" rx="10" fill={`url(#${tone})`} />
        <ellipse cx="35" cy="167" rx="19" ry="10" fill={`url(#${prefix}-shell)`} />
        <ellipse cx="76" cy="167" rx="19" ry="10" fill={`url(#${prefix}-shell)`} />
        <rect x="21" y="77" width="66" height="72" rx="25" fill={claimant ? "#7764b7" : "#bd7318"} />
        <rect x="17" y="72" width="67" height="72" rx="25" fill={`url(#${tone})`} />
        <path d="M25 100V93Q25 80 39 80" fill="none" stroke="#fff" strokeWidth="3" opacity=".5" strokeLinecap="round" />
        <rect x="33" y="87" width="36" height="36" rx="12" fill="#fff" opacity=".87" />
        {claimant ? <MessageCircle x="41" y="95" width="20" height="20" color="#7661b1" strokeWidth="1.8" /> :
          <Backpack x="41" y="94" width="20" height="22" color="#ad6810" strokeWidth="1.8" />}
        <circle cx="44" cy="132" r="2" fill="#fff" opacity=".65" />
        <circle cx="52" cy="132" r="2" fill="#fff" opacity=".65" />
        <circle cx="60" cy="132" r="2" fill="#fff" opacity=".65" />
        <rect x="42" y="59" width="20" height="21" rx="7" fill={`url(#${tone})`} />
        <rect x="48" y="-16" width="6" height="18" rx="3" fill={claimant ? "#b5a5de" : "#ffcb75"} />
        <circle cx="51" cy="-17" r="6" fill={claimant ? "#d9cdfb" : "#ffdd9c"} />
        <rect x="-5" y="20" width="18" height="29" rx="9" fill={`url(#${tone})`} />
        <rect x="91" y="20" width="18" height="29" rx="9" fill={`url(#${tone})`} />
        <rect x="5" y="4" width="98" height="66" rx="27" fill={claimant ? "#aaa5bf" : "#d2c4aa"} />
        <rect x="0" y="-1" width="98" height="66" rx="27" fill={`url(#${prefix}-shell)`} />
        <path d="M10 24Q10 9 27 8H65" fill="none" stroke="#fff" strokeWidth="3" strokeLinecap="round" opacity=".95" />
        <rect x="14" y="12" width="72" height="40" rx="16" fill={`url(#${prefix}-screen)`} />
        <path d="M21 25Q24 18 37 18H69" fill="none" stroke="#a2add7" strokeWidth="2" strokeLinecap="round" opacity=".22" />
        <g className="robot-eyes" fill={claimant ? "#d2bdff" : "#ffd183"}>
          <rect x="33" y="24" width="9" height="13" rx="4.5" />
          <rect x="59" y="24" width="9" height="13" rx="4.5" />
        </g>
        <path d="M43 43Q51 49 59 43" fill="none" stroke={claimant ? "#d2bdff" : "#ffd183"} strokeWidth="2" strokeLinecap="round" />
      </g>
    </g>
  </g>;
}

export default function RobotConversation() {
  const prefix = `chat-art-${useId().replace(/:/g, "")}`;
  return <div className="dashboard-scene robot-chat-scene" aria-hidden="true">
    <svg viewBox="0 0 400 310" className="robot-chat-art" focusable="false">
      <defs>
        <linearGradient id={`${prefix}-shell`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#fffef6" /><stop offset=".5" stopColor="#ececf4" /><stop offset="1" stopColor="#b3b3cd" />
        </linearGradient>
        <linearGradient id={`${prefix}-orange`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#ffe6a4" /><stop offset=".42" stopColor="#ffc05e" /><stop offset="1" stopColor="#dc8c25" />
        </linearGradient>
        <linearGradient id={`${prefix}-lavender`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#eee3ff" /><stop offset=".45" stopColor="#c6b5ee" /><stop offset="1" stopColor="#8872bf" />
        </linearGradient>
        <linearGradient id={`${prefix}-screen`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#353e60" /><stop offset="1" stopColor="#14192c" />
        </linearGradient>
        <radialGradient id={`${prefix}-glow`}>
          <stop offset="0" stopColor="#9c85ce" stopOpacity=".24" /><stop offset="1" stopColor="#9c85ce" stopOpacity="0" />
        </radialGradient>
      </defs>
      <ellipse cx="200" cy="177" rx="198" ry="130" fill={`url(#${prefix}-glow)`} />
      <ellipse cx="94" cy="278" rx="67" ry="11" fill="#0d1028" opacity=".5" />
      <ellipse cx="302" cy="278" rx="67" ry="11" fill="#0d1028" opacity=".5" />
      <path d="M150 172Q200 122 252 172" fill="none" stroke="#c7b5ed" strokeOpacity=".3" strokeWidth="2" strokeDasharray="4 7" />
      <Robot prefix={prefix} /><Robot prefix={prefix} claimant />
      <g className="robot-speech robot-speech--finder">
        <path d="M20 16H161Q173 16 173 28V49Q173 61 161 61H78L62 76L65 61H20Q8 61 8 49V28Q8 16 20 16Z" fill="#ffda95" />
        <text x="90" y="44" textAnchor="middle" fill="#684116" fontSize="12" fontWeight="750">Found an item!</text>
      </g>
      <g className="robot-speech robot-speech--claimant">
        <path d="M238 38H380Q392 38 392 50V72Q392 84 380 84H337L340 99L324 84H238Q226 84 226 72V50Q226 38 238 38Z" fill="#ece4ff" />
        <text x="309" y="66" textAnchor="middle" fill="#5d4b87" fontSize="12" fontWeight="750">Could it be mine?</text>
      </g>
      <g className="robot-typing" fill="#d8c7fc">
        <circle cx="184" cy="132" r="3" /><circle cx="198" cy="132" r="3" /><circle cx="212" cy="132" r="3" />
      </g>
      <Sparkles x="178" y="16" width="21" height="21" color="#ffd58d" opacity=".8" />
      <circle cx="19" cy="169" r="3" fill="#ffd58d" opacity=".55" />
      <circle cx="381" cy="185" r="4" fill="#c6b5ee" opacity=".5" />
      <text x="95" y="302" textAnchor="middle" className="robot-role robot-role--finder">Finder</text>
      <text x="302" y="302" textAnchor="middle" className="robot-role robot-role--claimant">Claimant</text>
    </svg>
  </div>;
}
