import { expectError, expectType } from "tsd";
import type { FormEvent } from "react";
import { queryOptions } from "@tanstack/react-query";
import { z } from "zod";
import { QueryForm } from "./src";

type ServerRecord = { id: string; name: string; seats: number };
type Input = { name: string; seats: string };
type Output = { name: string; seats: number };

const schema = z.object({
  name: z.string(),
  seats: z.string().transform(Number),
});

const query = queryOptions({
  queryKey: ["record", "a"],
  queryFn: async () => ({ id: "a", name: "Ada", seats: 2 }),
});

<QueryForm
  query={query}
  schema={schema}
  toValues={(record: ServerRecord): Input => ({ name: record.name, seats: String(record.seats) })}
  save={async (output: Output): Promise<ServerRecord> => ({ id: "a", name: output.name, seats: output.seats })}
>
  {({ form, handleSubmit, mutation, query: response }) => {
    expectType<string>(form.register("name").value);
    expectType<string>(form.register("seats").value);
    expectType<((event: FormEvent) => Promise<void>)>(handleSubmit);
    expectType<boolean>(mutation.isPending);
    expectType<ServerRecord>(response.data);
    return null;
  }}
</QueryForm>;

expectError(
  <QueryForm
    query={query}
    schema={schema}
    toValues={(record: ServerRecord): Input => ({ name: record.name, seats: String(record.seats) })}
    save={async (output: Output) => ({ id: "a", name: output.name, seats: "wrong" })}
  >{() => null}</QueryForm>,
);

expectError(
  <QueryForm
    query={query}
    schema={schema}
    toValues={(record: ServerRecord) => ({ name: record.name, seats: record.seats })}
    save={async (output: Output): Promise<ServerRecord> => ({ id: "a", name: output.name, seats: output.seats })}
  >{() => null}</QueryForm>,
);
