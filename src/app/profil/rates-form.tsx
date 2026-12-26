"use client";

import { useActionState } from "react";
import { saveRates } from "../actions";

export function RatesForm({ dailyRate, minDailyRate }: { dailyRate: number; minDailyRate: number }) {
  const [state, action, pending] = useActionState(saveRates, undefined);
  return (
    <form action={action} className="card space-y-3 p-4">
      <h2 className="font-semibold">Tarif freelance</h2>
      <p className="text-sm text-text-2">En € HT par jour. Le tarif est repris dans tes propositions ; le minimum fait baisser le score des missions moins bien payées et n&apos;est jamais communiqué.</p>
      <div className="grid grid-cols-2 gap-3">
        <label className="text-sm">
          Tarif proposé
          <input key={`t${dailyRate}`} name="dailyRate" type="number" inputMode="numeric" min={50} max={3000} required defaultValue={dailyRate} className="field mt-1" />
        </label>
        <label className="text-sm">
          Minimum accepté
          <input key={`m${minDailyRate}`} name="minDailyRate" type="number" inputMode="numeric" min={50} max={3000} required defaultValue={minDailyRate} className="field mt-1" />
        </label>
      </div>
      {state?.error && <p className="text-sm text-bad" role="alert">{state.error}</p>}
      {state?.ok && <p className="text-sm text-good" role="status">Enregistré. Les scores des missions sont à jour.</p>}
      <button className="btn btn-primary" disabled={pending}>
        {pending ? "Recalcul…" : "Enregistrer"}
      </button>
    </form>
  );
}
