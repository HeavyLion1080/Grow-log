import { requirePageAccess } from "@/app/access/require-access";
import Link from "next/link";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { getRoomOptions, loadBatches, loadStrains } from "../batches/batch-data";
import { isCurrent } from "../batches/batch-status";
import { phenoNumbering } from "../batches/pop-numbers";
import { motherOptions } from "../batches/mothers";
import { cutsOf } from "../batches/same-day-cuts";
import { StageDay } from "../batches/stage-day";
import { TestDatabaseProvider } from "../batches/test-database";
import { ZoneUseProvider } from "../batches/zone-use-provider";
import { zoneUse } from "../batches/zone-use";
import { databaseBadge } from "../database-badge";
import { HomeLink } from "../home-link";
import { gridOf } from "../rooms/zone-labels";
import { RoomForm } from "../rooms/room-form";
import { loadSettings } from "../settings/load-settings";
import { AddPhenosForm } from "../strains/add-phenos-form";
import { StrainForm } from "../strains/strain-form";
import { tapLinkClass } from "../tap-size";
import { PlantsStep } from "./plants-step";
import { SetupNav } from "./setup-nav";
import { firstOpenStep, plantForms, readSetup, setupHref, setupLinks, STEP_NAMES, STEPS } from "./steps";
import { WeighStep } from "./weigh-step";

type PageParams = Record<string, string | string[] | undefined>;

const counted = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
const hintClass = "text-sm text-zinc-600 dark:text-zinc-400";
const boxClass = "rounded border border-zinc-300 px-4 py-3 font-medium dark:border-zinc-700";

/** Sets up an empty app step by step (T13d), with the same forms as the other pages. */
async function Setup({ searchParams }: { searchParams: Promise<PageParams> }) {
  await connection();
  await requirePageAccess();
  const [loaded, { allStrains, allPhenos, sownPhenos, options }, rooms, settings] = await Promise.all([
    loadBatches(),
    loadStrains(),
    getRoomOptions(),
    loadSettings(),
  ]);
  const current = loaded.batches.filter(isCurrent);
  const counts = { rooms: rooms.length, strains: allStrains.length, batches: loaded.batches.length };
  const canImport = counts.strains === 0 && counts.batches === 0;
  const at = readSetup(await searchParams, counts);

  if (!at) {
    return (
      <>
        {current.length > 0 && (
          <p>
            You already have {counted(current.length, "batch", "batches")} going. You can still use these
            steps to add more.
          </p>
        )}
        <h2 className="text-lg font-medium">Do you have plants growing right now?</h2>
        <nav aria-label="Plants growing right now" className="flex flex-col gap-3">
          <Link href={setupHref("existing", firstOpenStep(counts))} className={`${tapLinkClass} ${boxClass}`}>
            Yes, I&apos;m already growing
          </Link>
          <Link href={setupHref("new", firstOpenStep(counts))} className={`${tapLinkClass} ${boxClass}`}>
            No, I&apos;m starting fresh
          </Link>
        </nav>
        <p className={hintClass}>You can skip any step and do it later.</p>
        {canImport && (
          <p>
            A lot of plants?{" "}
            <Link href="/import" className={tapLinkClass}>
              Import a sheet instead
            </Link>
          </p>
        )}
      </>
    );
  }

  const { garden, step } = at;
  if (at.isMissing) redirect(setupHref(garden, step));
  const links = setupLinks(garden, step, counts);
  const phenosOf = (strainId: string) => allPhenos.filter((p) => p.strainId === strainId);
  const forms = plantForms({
    roomsWithZones: rooms.length,
    strains: allStrains.length,
    strainsWithPhenos: options.length,
  });

  return (
    <>
      <h2 className="text-lg font-medium">
        {STEP_NAMES[step]}{" "}
        {step !== "done" && (
          <span className="text-sm font-normal text-zinc-500">
            step {STEPS.indexOf(step) + 1} of {STEPS.length - 1}
          </span>
        )}
      </h2>

      {step === "rooms" && (
        <>
          <p className={hintClass}>
            A room is any space you grow in, also a tent. A tent is a room with one table. One tent for
            veg and flower? Pick either type: it&apos;s only a label. Rows and columns are the spots
            plants stand in, so 2 by 2 is 4 spots.
          </p>
          {rooms.length > 0 && (
            <ul aria-label="Rooms so far" className="flex flex-col gap-1">
              {rooms.map((r) => (
                <li key={r.id}>
                  {r.name} <span className="text-sm text-zinc-500">{r.type}</span>:{" "}
                  {r.tables
                    .map((t) => {
                      const grid = gridOf(t.zones.map((z) => z.spot ?? z.label));
                      return `${t.name}${grid ? ` (${grid.rows} by ${grid.columns})` : ""}`;
                    })
                    .join(", ")}
                </li>
              ))}
            </ul>
          )}
          <RoomForm />
          <p className={hintClass}>Add or change rooms any time under Rooms on Home.</p>
        </>
      )}

      {step === "strains" && (
        <>
          <p className={hintClass}>
            {garden === "existing"
              ? "Add every strain you're growing now. The plants come in the next step."
              : "Add the strains you're about to start."}
          </p>
          {canImport && (
            <p className={hintClass}>
              A lot to type?{" "}
              <Link href="/import" className={tapLinkClass}>
                Import a sheet
              </Link>{" "}
              instead. That only works until you add a strain.
            </p>
          )}
          {allStrains.length > 0 && (
            <ul aria-label="Strains so far" className="flex flex-col gap-1">
              {allStrains.map((s) => (
                <li key={s.id}>
                  {s.name} <span className="text-sm text-zinc-500">{s.breeder}</span>
                </li>
              ))}
            </ul>
          )}
          <StrainForm isSetup />
          <p className={hintClass}>Add or change strains any time under Strains on Home.</p>
        </>
      )}

      {step === "plants" && forms.needs && (
        <p>
          Plants need a {forms.needs === "rooms" ? "room to stand in" : "strain"} first.{" "}
          <Link href={setupHref(garden, forms.needs)} className={tapLinkClass}>
            Add a {forms.needs === "rooms" ? "room" : "strain"}
          </Link>
        </p>
      )}
      {step === "plants" && !forms.needs && (
        <>
          {garden === "existing" && (
            <p className={hintClass}>
              Plants that are already hanging to dry? Add them in flower, then log their harvest from
              their page.
            </p>
          )}
          <ZoneUseProvider value={zoneUse(loaded.batches)}>
            <PlantsStep
              garden={garden}
              popStrains={allStrains.map(({ id, name, breeder, nicknames, isAutoflower, origin }) => ({
                id,
                name,
                breeder,
                nicknames,
                isAutoflower,
                numbering: phenoNumbering(origin, phenosOf(id), sownPhenos),
              }))}
              strains={options}
              rooms={rooms}
              cuts={cutsOf(loaded.batches, (id) => loaded.zoneNames.get(id))}
              mothers={motherOptions(loaded.batches)}
              phenoForms={
                <div className="flex flex-col">
                  {allStrains.map((s) => (
                    <AddPhenosForm
                      key={s.id}
                      strainId={s.id}
                      numbering={phenoNumbering(s.origin, phenosOf(s.id), sownPhenos)}
                      asksForCuts={s.origin !== "clone"}
                      title={`Add a number to ${s.name}`}
                      startsOpen={!forms.canPickPheno && allStrains.length === 1}
                    />
                  ))}
                </div>
              }
            />
          </ZoneUseProvider>
          {current.length > 0 && (
            <details className="rounded border border-zinc-300 px-3 dark:border-zinc-700">
              <summary className="font-medium">
                In so far: {counted(current.length, "batch", "batches")},{" "}
                {counted(
                  current.reduce((n, b) => n + b.plantCount, 0),
                  "plant",
                  "plants",
                )}
              </summary>
              <ul className="flex flex-col gap-2 pb-3 text-sm">
                {current.map((b) => (
                  <li key={b.id}>
                    {b.strainName} #{b.phenoNumber}, {b.label}
                    <span className="flex flex-wrap gap-x-2 text-zinc-600 dark:text-zinc-400">
                      <StageDay
                        stage={b.stage}
                        startedAt={b.stageStartedAt}
                        isEstimated={b.isStageStartEstimated}
                      />
                      {b.zoneId && loaded.zoneNames.get(b.zoneId)}
                    </span>
                  </li>
                ))}
              </ul>
            </details>
          )}
          <p className={hintClass}>Add more any time under Batches on Home, or open this again from Settings.</p>
        </>
      )}

      {step === "weighing" && <WeighStep settings={settings} nextHref={links.next!.href} />}

      {step === "done" && (
        <>
          <p>
            You have {counted(counts.rooms, "room", "rooms")}, {counted(counts.strains, "strain", "strains")}{" "}
            and {counted(current.length, "batch", "batches")}.{" "}
            {current.length > 0
              ? "Home shows them by stage, with the day each one is on."
              : "Once you add plants, Home shows them by stage, with the day each one is on."}
          </p>
          <p>
            <Link href="/" className={`${tapLinkClass} ${boxClass}`}>
              Go to Home
            </Link>
          </p>
          <p className={hintClass}>To carry on with these steps later, open Settings, then Set up step by step.</p>
        </>
      )}

      {/* Drawn anew once something is added, so its question about what was typed goes away. */}
      <SetupNav key={[step, ...Object.values(counts), allPhenos.length].join(" ")} {...links} />
    </>
  );
}

export default function SetupPage({ searchParams }: { searchParams: Promise<PageParams> }) {
  return (
    <main className="mx-auto flex w-full max-w-xl flex-col gap-4 p-6">
      <HomeLink />
      <h1 className="text-2xl font-semibold">Set up your grow</h1>
      <TestDatabaseProvider isOn={databaseBadge(process.env) === "dev"}>
        <Suspense fallback={<p className="text-zinc-500">Loading…</p>}>
          <Setup searchParams={searchParams} />
        </Suspense>
      </TestDatabaseProvider>
    </main>
  );
}
