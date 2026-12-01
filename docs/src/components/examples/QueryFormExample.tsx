import { useMemo, useRef, useState } from "react";
import {
  QueryClient,
  QueryClientProvider,
  useQueryClient,
} from "@tanstack/react-query";
import { QueryForm } from "el-form-react-query";
import { z } from "zod";

type Reservation = {
  id: string;
  guest: string;
  seats: number;
  note: string;
  refreshedAt: string;
};

const reservationSchema = z.object({
  guest: z.string().trim().min(2, "Enter at least two characters"),
  seats: z
    .string()
    .regex(/^[1-9]\d*$/, "Enter a positive whole number")
    .transform(Number)
    .refine(Number.isSafeInteger, "Enter a safe whole number"),
  note: z.string().trim().min(2, "Add a short note"),
});

function ReservationEditor() {
  const queryClient = useQueryClient();
  const serverFixture = useRef<Reservation>({
    id: "reservation-42",
    guest: "Ada Lovelace",
    seats: 2,
    note: "Window table",
    refreshedAt: "Initial record",
  });
  const [failNextSave, setFailNextSave] = useState(false);
  const [lastParsedPayload, setLastParsedPayload] = useState<string>("No save yet");
  const queryKey = ["reservation", serverFixture.current.id] as const;

  const refreshFromServer = () => {
    const refreshed: Reservation = {
      ...serverFixture.current,
      note: `${serverFixture.current.note} · refreshed`,
      refreshedAt: "Refetched from the server",
    };
    serverFixture.current = refreshed;
    void queryClient.invalidateQueries({ queryKey });
  };

  return (
    <section className="rounded-lg border border-solid border-gray-300 p-5 dark:border-gray-600">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="mb-1 text-lg">Reservation editor</h3>
          <p className="mb-0 text-sm">
            The form edits text, while <code>save</code> receives a number.
          </p>
        </div>
        <button
          className="button button--secondary button--sm"
          type="button"
          onClick={refreshFromServer}
        >
          Refresh record
        </button>
      </div>

      <QueryForm
        schema={reservationSchema}
        query={{
          queryKey,
          queryFn: async () => serverFixture.current,
        }}
        toValues={(reservation) => ({
          guest: reservation.guest,
          seats: String(reservation.seats),
          note: reservation.note,
        })}
        save={async (parsed) => {
          await new Promise((resolve) => setTimeout(resolve, 250));
          if (failNextSave) {
            setFailNextSave(false);
            throw new Error("The reservation service is temporarily unavailable.");
          }

          const saved: Reservation = {
            id: serverFixture.current.id,
            guest: parsed.guest.trim(),
            seats: parsed.seats,
            note: parsed.note.trim(),
            refreshedAt: "Saved and normalized by the server",
          };
          serverFixture.current = saved;
          setLastParsedPayload(JSON.stringify(parsed));
          return saved;
        }}
        pending={<p role="status">Loading reservation…</p>}
        renderError={(error, retry) => (
          <div role="alert">
            <p>Could not load the reservation. {error.message}</p>
            <button className="button button--secondary button--sm" type="button" onClick={retry}>
              Retry load
            </button>
          </div>
        )}
      >
        {({ form, mutation, query, handleSubmit }) => (
          <form onSubmit={handleSubmit} className="space-y-4">
            <label className="block">
              Guest
              <input className="mt-1 block w-full" {...form.register("guest")} />
              {form.formState.errors.guest && (
                <span className="query-form-error block text-sm" role="alert">
                  {form.formState.errors.guest}
                </span>
              )}
            </label>
            <label className="block">
              Seats
              <input className="mt-1 block w-full" inputMode="numeric" {...form.register("seats")} />
              {form.formState.errors.seats && (
                <span className="query-form-error block text-sm" role="alert">
                  {form.formState.errors.seats}
                </span>
              )}
            </label>
            <label className="block">
              Note
              <input className="mt-1 block w-full" {...form.register("note")} />
              {form.formState.errors.note && (
                <span className="query-form-error block text-sm" role="alert">
                  {form.formState.errors.note}
                </span>
              )}
            </label>
            {mutation.error instanceof Error && (
              <p role="alert">Save failed. {mutation.error.message} Try again.</p>
            )}
            <div className="flex flex-wrap items-center gap-2">
              <button className="button button--primary" disabled={mutation.isPending} type="submit">
                {mutation.isPending ? "Saving…" : "Save reservation"}
              </button>
              <button
                className="button button--secondary button--sm"
                type="button"
                onClick={() => setFailNextSave(true)}
              >
                Make next save fail
              </button>
            </div>
            <output className="mb-0 block text-sm opacity-80" aria-live="polite" data-testid="query-form-cache-receipt">
              Cached canonical record. {query.data.guest}, {query.data.seats} seats, {query.data.note}. {query.data.refreshedAt}.
            </output>
            <output className="mb-0 block text-sm opacity-80" data-testid="query-form-parsed-payload">
              Parsed save payload. {lastParsedPayload}
            </output>
          </form>
        )}
      </QueryForm>
    </section>
  );
}

/** A self-contained browser example. It never contacts an external server. */
export function QueryFormExample() {
  const client = useMemo(
    () =>
      new QueryClient({
        defaultOptions: { queries: { retry: false } },
      }),
    []
  );

  return (
    <QueryClientProvider client={client}>
      <ReservationEditor />
    </QueryClientProvider>
  );
}
