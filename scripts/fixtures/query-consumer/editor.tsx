import { QueryForm } from "el-form-react-query";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { z } from "zod";

const schema = z.object({ seats: z.string().regex(/^\d+$/).transform(Number) });
const record = { id: "row", seats: 2 };
const client = new QueryClient();

export function Editor() {
  return (
    <QueryClientProvider client={client}>
      <QueryForm
        query={{ queryKey: ["row", record.id], queryFn: async () => record }}
        schema={schema}
        toValues={row => ({ seats: String(row.seats) })}
        save={async parsed => {
          const seats: number = parsed.seats;
          // @ts-expect-error A parsed count cannot still be an input string.
          const raw: string = parsed.seats;
          void raw;
          return { ...record, seats };
        }}
      >
        {({ form, handleSubmit }) => (
          <form onSubmit={handleSubmit}>
            <input {...form.register("seats")} />
            <button type="submit">Save</button>
          </form>
        )}
      </QueryForm>
    </QueryClientProvider>
  );
}
