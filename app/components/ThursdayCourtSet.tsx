"use client";

import Image from "next/image";
import { Fragment, useEffect, useRef, useState, type ReactNode } from "react";
import { thursdayRotationCount } from "@/lib/thursdayProgram";
import { CourtScoreInput, CourtWinChance, PadelCourt } from "./PadelCourt";

const courtSponsors: Partial<Record<number, { src: string; alt: string; width: number; height: number }>> = {
  1: { src: "/thursday-court-lokalbolig.webp", alt: "LokalBolig", width: 640, height: 203 },
};

export function ThursdayCourt({ label, matchNumber, header, children }: {
  label: string;
  matchNumber: number;
  header: ReactNode;
  children: ReactNode[];
}) {
  const hasExtraSets = children.length > thursdayRotationCount;
  const sponsor = courtSponsors[matchNumber];

  return <PadelCourt label={label} header={header} backgroundImage="/thursday-padel-court.webp">
    <div className="pointer-events-none absolute inset-0 select-none">
      {sponsor && <Image
        {...sponsor}
        unoptimized
        className="absolute left-[26%] top-1/2 h-auto w-[36%] -translate-x-1/2 -translate-y-1/2 -rotate-25 opacity-35"
      />}
      <Image
        src="/thursday-court-padelhuset.webp"
        alt="Padelhuset"
        width={640}
        height={90}
        unoptimized
        className="absolute left-[74%] top-1/2 h-auto w-[36%] -translate-x-1/2 -translate-y-1/2 -rotate-25 opacity-55"
      />
    </div>
    <div className="relative grid min-h-[max(15rem,50cqw)] grid-rows-[3fr_14fr_3fr] px-[5%]">
      <div
        className="row-start-2 min-w-0 self-center overflow-x-auto overscroll-x-contain [scrollbar-width:none]"
        role={hasExtraSets ? "region" : undefined}
        aria-label={hasExtraSets ? `Sæt for ${label}` : undefined}
        tabIndex={hasExtraSets ? 0 : undefined}
      >
        <div className="grid auto-cols-max grid-cols-[max(min(100%,calc(45cqw+7.75rem)),calc(100%-6rem))] grid-rows-[repeat(2,auto_auto_0.875rem)_auto_auto] gap-x-1 gap-y-0.5">
          {children.map((set, index) => set && (
            <div
              key={index}
              className="grid min-w-0 grid-rows-subgrid"
              style={{ gridRow: `${(index % thursdayRotationCount) * 3 + 1} / span 2`, gridColumn: Math.floor(index / thursdayRotationCount) + 1 }}
            >
              {set}
            </div>
          ))}
        </div>
      </div>
    </div>
  </PadelCourt>;
}

type PlayerName = string | null | undefined;
type Team = readonly [PlayerName, PlayerName];

function playerNameOptions(fullName: string) {
  const [firstName, ...remainingNames] = fullName.split(/\s+/);
  const surname = remainingNames.at(-1) ?? firstName;
  const initial = remainingNames.length ? `${Array.from(firstName)[0]}. ${surname}` : fullName;
  return { initial, surname };
}

function ThursdayTeamNames({ team, fineDebtByName }: {
  team: Team;
  fineDebtByName?: Readonly<Record<string, number>>;
}) {
  const firstName = team[0]?.trim() || "?";
  const secondName = team[1]?.trim() || "?";
  const firstOwesFine = (fineDebtByName?.[firstName] ?? 0) > 0;
  const secondOwesFine = (fineDebtByName?.[secondName] ?? 0) > 0;
  const rowRef = useRef<HTMLDivElement>(null);
  const [labels, setLabels] = useState<readonly [string, string]>([firstName, secondName]);

  useEffect(() => {
    const row = rowRef.current;
    const measure = document.createElement("canvas").getContext("2d");
    if (!row || !measure) return;

    const first = playerNameOptions(firstName);
    const second = playerNameOptions(secondName);
    const options = [
      [firstName, secondName],
      [firstName, second.initial], [first.initial, secondName],
      [first.initial, second.initial],
      [firstName, second.surname], [first.surname, secondName],
      [first.initial, second.surname], [first.surname, second.initial],
      [first.surname, second.surname],
    ] as const;

    const fitNames = () => {
      const { fontSize, fontWeight, fontFamily, paddingLeft, paddingRight, columnGap } = getComputedStyle(row);
      measure.font = `${fontWeight} ${fontSize} ${fontFamily}`;
      const fixedItems = [...row.querySelectorAll<HTMLElement>("[data-team-spacing]")];
      const spacing = fixedItems.reduce((width, item) => width + item.getBoundingClientRect().width, 0)
        + (fixedItems.length + 1) * parseFloat(columnGap) + parseFloat(paddingLeft) + parseFloat(paddingRight);
      const available = row.clientWidth - spacing;
      const best = options.find(([a, b]) => measure.measureText(a).width + measure.measureText(b).width <= available)
        ?? options[options.length - 1];
      setLabels(previous => previous[0] === best[0] && previous[1] === best[1] ? previous : best);
    };

    fitNames();
    const observer = new ResizeObserver(fitNames);
    observer.observe(row);
    document.fonts.addEventListener("loadingdone", fitNames);
    return () => {
      observer.disconnect();
      document.fonts.removeEventListener("loadingdone", fitNames);
    };
  }, [firstName, secondName, firstOwesFine, secondOwesFine]);

  return <div ref={rowRef} className="flex min-w-0 max-w-[calc(45cqw-0.5rem)] items-center gap-1 py-0.5 pr-1 text-base font-bold leading-tight text-amber-200">
    {([firstName, secondName] as const).map((name, index) => (
      <Fragment key={index}>
        {index > 0 && <span data-team-spacing className="shrink-0">&amp;</span>}
        <span className="min-w-0 truncate">
          <span className="sr-only">{name}</span>
          <span aria-hidden="true">{labels[index]}</span>
        </span>
        {(index === 0 ? firstOwesFine : secondOwesFine) && <span data-team-spacing className="shrink-0 text-xs" title="Skylder til bødekassen">💰</span>}
      </Fragment>
    ))}
  </div>;
}

export default function ThursdayCourtSet({ number, court, teams, fineDebtByName, probabilityA, score, eloGain, disabled = false, onScore }: {
  number: number;
  court: string;
  teams?: [Team, Team];
  fineDebtByName?: Readonly<Record<string, number>>;
  probabilityA?: number;
  score: { a: number; b: number };
  eloGain?: string;
  disabled?: boolean;
  onScore: (side: "a" | "b", value: string) => void;
}) {
  const percentA = probabilityA === undefined ? undefined : Math.round(100 * probabilityA);
  const showElo = teams && number <= thursdayRotationCount && probabilityA !== undefined;
  const columns = teams ? ["minmax(0,1fr)"] : [];
  if (probabilityA !== undefined) columns.push("2.25rem");
  columns.push("2.5rem");
  if (showElo) columns.push("2.5rem");

  return <article
    aria-label={`${court}, sæt ${number}`}
    className={`row-span-2 grid grid-rows-subgrid items-center px-2 py-1 [text-shadow:0_1px_2px_#001329,0_0_5px_#001329] ${teams && number > thursdayRotationCount ? "w-56" : ""}`}
    style={{ gridTemplateColumns: columns.join(" ") }}
  >
    {(["a", "b"] as const).map((side, index) => (
      <Fragment key={side}>
        {teams && <ThursdayTeamNames team={teams[index]} fineDebtByName={fineDebtByName} />}
        {probabilityA !== undefined && percentA !== undefined && <CourtWinChance
          side={side === "a" ? "A" : "B"}
          probability={side === "a" ? probabilityA : 1 - probabilityA}
          percent={side === "a" ? percentA : 100 - percentA}
          textSize="text-sm"
        />}
        <div className="mx-auto w-full max-w-14 px-0.5 [&_input]:text-base">
          <CourtScoreInput
            value={score[side]}
            empty={false}
            label={`${court}, sæt ${number}, hold ${side.toUpperCase()}`}
            tiebreak={false}
            disabled={disabled}
            onChange={value => onScore(side, value)}
          />
        </div>
      </Fragment>
    ))}
    {showElo && <span title={eloGain ? "Største Elo-fremgang i sættet" : undefined} className="col-start-4 row-span-2 row-start-1 self-center text-center text-xs font-semibold whitespace-nowrap text-emerald-200 tabular-nums">
      {eloGain}
    </span>}
  </article>;
}
