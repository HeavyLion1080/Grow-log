// Every form in this folder that saves an event says "Test database" next to Save (T13c15), and so does Edit
// strain. A form in another folder has to be added here by hand. The weighing screen shows its own.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, it } from "vitest";

const read = (...path: string[]) => readFileSync(join(__dirname, ...path), "utf8");

it("puts the note in every form that saves an event", () => {
  const forms = readdirSync(__dirname, { recursive: true, encoding: "utf8" })
    .filter((name) => name.endsWith(".tsx"))
    .map((name) => ({ name, text: read(name) }))
    // Not harvest-question.tsx, which only has buttons for the move forms.
    .filter((f) => f.text.includes('type="submit"') && f.text.includes("<form"));
  expect(forms.length).toBeGreaterThanOrEqual(9);
  // Its autoflower checkbox logs flips again.
  forms.push({ name: "edit-strain-form", text: read("../strains/edit-strain-form.tsx") });
  // Marking plants male archives their batches.
  forms.push({ name: "edit-pheno-sex-form", text: read("../strains/edit-pheno-sex-form.tsx") });
  // The import saves a whole grow's events.
  forms.push({ name: "import-form", text: read("../import/import-form.tsx") });
  // A run's flip, dates and batches.
  for (const name of ["flip-form", "run-dates", "run-batches-form"]) {
    forms.push({ name, text: read(`../runs/${name}.tsx`) });
  }
  // Ticking a task saves an event on each batch.
  forms.push({ name: "today-list", text: read("../today/today-list.tsx") });
  for (const f of forms) expect(f.text.includes("<TestDatabaseNote />"), f.name).toBe(true);
});

it("turns the note on from the page, since it's off by default", () => {
  for (const page of ["page.tsx", "[id]/page.tsx", "../strains/page.tsx", "../import/page.tsx", "../setup/page.tsx", "../runs/[id]/page.tsx", "../today/page.tsx", "../page.tsx", "../rooms/[id]/plants/page.tsx"]) {
    expect(/<TestDatabaseProvider\b/.test(read(page)), page).toBe(true);
  }
  // Both forms on a strain that save events are inside it.
  const inside = /<TestDatabaseProvider\b[\s\S]*<\/TestDatabaseProvider>/.exec(read("../strains/page.tsx"))?.[0];
  expect(inside).toContain("<EditStrain");
  expect(inside).toContain("<EditPhenoSex");
});
