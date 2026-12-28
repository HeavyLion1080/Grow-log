"use client";

import { startTransition, useState } from "react";
import { useSaveAction } from "@/app/save-form";
import { removeTable, type RoomState, updateTable } from "./actions";
import { MoveTable, type OtherRoom, UndoTableMove } from "./move-table";
import { RemoveButton } from "./remove-button";
import { tableValues } from "./room-values";
import { inputClass, TableFields } from "./table-fields";
import { HideButton } from "./hide-button";
import { OwnLabels, type TypedLabels } from "./own-labels";
import { gridOf, type SavedZone } from "./zone-labels";

const initialState: RoomState = {};
type Table = { id: string; name: string; lengthFt: number | null; widthFt: number | null; zones: SavedZone[]; /** The room it was carried here from (T66). */ cameFrom?: string };
type Props = {
  table: Table;
  /** The other tables in its room, which can move along (T267). */
  others: Table[];
  rooms: OtherRoom[];
};

/** An Edit button that opens a form to fix a table's name, rows and columns, or remove it. */
export function EditTable(props: Props) {
  const [isOpen, setIsOpen] = useState(false);

  if (!isOpen) {
    return (
      <button type="button" onClick={() => setIsOpen(true)} className="text-sm underline">
        Edit
      </button>
    );
  }
  return <EditTableForm {...props} onClose={() => setIsOpen(false)} />;
}

function EditTableForm({ table, others, rooms, onClose }: Props & { onClose: () => void }) {
  // As it was when the form opened. The page can load a newer table while it's open.
  const [opened] = useState(table);
  const [typed, setTyped] = useState<TypedLabels>({});
  const [state, save, pending] = useSaveAction(async (_prev: RoomState, formData: FormData) => {
    const result = await updateTable(formData);
    if (result.ok) onClose();
    return result;
  }, initialState);
  const spots = opened.zones.filter((z) => !z.isHidden).map((z) => z.spot);
  const grid = gridOf(spots);
  const values = tableValues(opened);

  return (
    <div className="my-2 flex flex-col gap-4 border-y border-zinc-200 py-3 dark:border-zinc-800">
      <form
        // Not action={save}: React clears the form after an action, even a failed one.
        onSubmit={(e) => {
          e.preventDefault();
          const formData = new FormData(e.currentTarget);
          formData.set("tableId", opened.id);
          formData.set("opened", values);
          startTransition(() => save(formData));
        }}
        className="flex flex-col gap-4"
      >
        {grid ? (
          <TableFields startName={opened.name} saved={{ grid, zones: opened.zones }} />
        ) : (
          <>
            <label className="flex flex-col gap-1">
              <span className="text-sm font-medium">Table name</span>
              <input name="tableName" required defaultValue={opened.name} className={inputClass} />
              <span className="text-xs text-zinc-500">
                Its zones aren&apos;t in rows and columns, so only names and labels can be changed.
              </span>
            </label>
            <OwnLabels spots={spots} zones={opened.zones} typed={typed} onType={setTyped} />
          </>
        )}

        <fieldset className="flex flex-col gap-1">
          <legend className="text-sm font-medium">Size in feet (optional)</legend>
          <div className="flex items-end gap-3">
            {([["lengthFt", "Length", opened.lengthFt], ["widthFt", "Width", opened.widthFt]] as const).map(([field, label, value]) => (
              <label key={field} className="flex flex-col gap-1">
                <span className="text-sm">{label}</span>
                <input name={field} inputMode="decimal" autoComplete="off" defaultValue={value ?? ""} className={`${inputClass} w-24`} />
              </label>
            ))}
          </div>
          <span className="text-xs text-zinc-500">Shows what a harvest gave per square foot.</span>
        </fieldset>

        <p className="text-xs text-zinc-500">
          This fixes the table, so new names show on past entries too. For a different table,
          add a new one.
        </p>

        {state.error && !pending && <p className="text-sm text-red-600">{state.error}</p>}

        <div className="flex gap-2">
          <button
            type="submit"
            disabled={pending}
            className="rounded bg-zinc-900 px-4 py-2 text-white disabled:opacity-50 dark:bg-zinc-100 dark:text-zinc-900"
          >
            {pending ? "Saving…" : "Save"}
          </button>
          <button type="button" onClick={onClose} disabled={pending} className="px-4 py-2">
            Cancel
          </button>
        </div>
      </form>

      <MoveTable table={opened} others={others} rooms={rooms} />
      {opened.cameFrom && <UndoTableMove tableId={opened.id} from={opened.cameFrom} />}

      <HideButton kind="table" id={opened.id} name={opened.name} />

      <RemoveButton
        what="table"
        confirmText={`Remove ${opened.name} and its zones? This only works if no batch has ever been in it.`}
        remove={() => {
          const formData = new FormData();
          formData.set("tableId", opened.id);
          formData.set("opened", values);
          return removeTable(formData);
        }}
      />
    </div>
  );
}
