"use client";

import * as React from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  clientJobIntakeSchema,
  type ClientJobIntakeValues,
} from "@/lib/schemas";
import {
  Alert,
  AlertDescription,
  AlertTitle,
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
  Checkbox,
  Form,
  FormControl,
  FormDescription,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
  HedgehogMascot,
  InlineCode,
  Input,
  MaterialIcon,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Switch,
  Textarea,
} from "@/components/ui";

interface HealthResponse {
  status: string;
  service: string;
}

interface CreatedJobResult {
  onChainJobId: string;
  escrowAmountMeurc: string;
  assetCategory: ClientJobIntakeValues["assetCategory"];
  matcherStatus: "MATCHED" | "OPEN";
  txHash: string;
}

export function ClientJobIntakeForm() {
  const queryClient = useQueryClient();

  // React Query: live protocol health probe against GET /api/health
  const healthQuery = useQuery<HealthResponse>({
    queryKey: ["veles-health"],
    queryFn: async () => {
      const response = await fetch("/api/health");
      if (!response.ok) {
        throw new Error("Health endpoint unreachable");
      }
      return response.json() as Promise<HealthResponse>;
    },
  });

  // React Hook Form + Zod resolver
  const form = useForm<ClientJobIntakeValues>({
    resolver: zodResolver(clientJobIntakeSchema),
    defaultValues: {
      assetCategory: "vehicle",
      escrowAmountMeurc: "450.00",
      incidentLatitude: "45.8150",
      incidentLongitude: "15.9819",
      damageNotes:
        "Front-right hull impact recorded at Marina Split pier B4. Structural composite inspection requested.",
      attachRegistryCredentialProof: true,
      autoTriggerMatcher: true,
    },
  });

  // React Query mutation: simulate locking mEURC & syncing receipt via viem
  const createJobMutation = useMutation<
    CreatedJobResult,
    Error,
    ClientJobIntakeValues
  >({
    mutationFn: async (values) => {
      await new Promise((resolve) => setTimeout(resolve, 250));
      const nextId = `#JOB-${1043 + Math.floor(Math.random() * 50)}`;
      return {
        onChainJobId: nextId,
        escrowAmountMeurc: `${Number(values.escrowAmountMeurc).toFixed(2)} mEURC`,
        assetCategory: values.assetCategory,
        matcherStatus: values.autoTriggerMatcher ? "MATCHED" : "OPEN",
        txHash: "0x94e2c7a4f1b8d30e6c1a28b9f04e71d2a5c83b19",
      };
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["veles-health"] });
    },
  });

  function onSubmit(values: ClientJobIntakeValues) {
    createJobMutation.mutate(values);
  }

  return (
    <Card variant="product">
      <CardHeader>
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <Badge variant="uppercase">CLIENT ESCROW FLOW</Badge>
              <Badge
                variant={
                  healthQuery.data?.status === "ok" ? "success" : "secondary"
                }
              >
                <MaterialIcon
                  name={
                    healthQuery.data?.status === "ok"
                      ? "check_circle"
                      : "sync"
                  }
                  size="xs"
                  className="mr-1"
                />
                {healthQuery.isLoading
                  ? "Checking Node..."
                  : healthQuery.data?.status === "ok"
                    ? `${healthQuery.data.service} RPC Online`
                    : "RPC Standby"}
              </Badge>
            </div>
            <CardTitle className="mt-1">
              Create a New Damage Assessment Job
            </CardTitle>
            <CardDescription>
              Validated with <strong>React Hook Form</strong> +{" "}
              <InlineCode>zod</InlineCode> and synchronized via{" "}
              <strong>React Query</strong>. Prove vehicle or vessel ownership
              against the <strong>Registry</strong> without revealing personal
              registration data on-chain.
            </CardDescription>
          </div>
          <HedgehogMascot pose="registry" className="hidden sm:block" />
        </div>
      </CardHeader>

      <Form {...form}>
        <form onSubmit={form.handleSubmit(onSubmit)} noValidate>
          <CardContent className="grid grid-cols-1 gap-5 pt-4 md:grid-cols-2">
            <FormField
              control={form.control}
              name="assetCategory"
              render={({ field }) => (
                <FormItem>
                  <FormLabel className="inline-flex items-center gap-1.5">
                    <MaterialIcon name="directions_car" size="sm" />
                    Registry Asset Category
                  </FormLabel>
                  <Select
                    onValueChange={field.onChange}
                    defaultValue={field.value}
                  >
                    <FormControl>
                      <SelectTrigger>
                        <SelectValue placeholder="Select asset category" />
                      </SelectTrigger>
                    </FormControl>
                    <SelectContent>
                      <SelectItem value="vehicle">
                        Motor Vehicle (Road Registry)
                      </SelectItem>
                      <SelectItem value="vessel">
                        Maritime Vessel (Port Registry)
                      </SelectItem>
                      <SelectItem value="commercial">
                        Commercial Fleet / Heavy Transport
                      </SelectItem>
                    </SelectContent>
                  </Select>
                  <FormDescription>
                    Determines which <strong>Registry</strong> Merkle root
                    verifies your asset <strong>Credential</strong>.
                  </FormDescription>
                  <FormMessage />
                </FormItem>
              )}
            />

            <FormField
              control={form.control}
              name="escrowAmountMeurc"
              render={({ field }) => (
                <FormItem>
                  <FormLabel className="inline-flex items-center gap-1.5">
                    <MaterialIcon name="account_balance_wallet" size="sm" />
                    Escrowed Payment (mEURC)
                  </FormLabel>
                  <FormControl>
                    <Input placeholder="e.g. 450.00" {...field} />
                  </FormControl>
                  <FormDescription>
                    Locked in <InlineCode>JobEscrow.sol</InlineCode> until{" "}
                    <strong>Assessment Report</strong> completion.
                  </FormDescription>
                  <FormMessage />
                </FormItem>
              )}
            />

            <FormField
              control={form.control}
              name="incidentLatitude"
              render={({ field }) => (
                <FormItem>
                  <FormLabel className="inline-flex items-center gap-1.5">
                    <MaterialIcon name="my_location" size="sm" />
                    Incident Latitude
                  </FormLabel>
                  <FormControl>
                    <Input placeholder="45.8150" {...field} />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />

            <FormField
              control={form.control}
              name="incidentLongitude"
              render={({ field }) => (
                <FormItem>
                  <FormLabel className="inline-flex items-center gap-1.5">
                    <MaterialIcon name="explore" size="sm" />
                    Incident Longitude
                  </FormLabel>
                  <FormControl>
                    <Input placeholder="15.9819" {...field} />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />

            <FormField
              control={form.control}
              name="damageNotes"
              render={({ field }) => (
                <FormItem className="md:col-span-2">
                  <FormLabel className="inline-flex items-center gap-1.5">
                    <MaterialIcon name="description" size="sm" />
                    Incident & Damage Notes (Encrypted for Assigned Assessor)
                  </FormLabel>
                  <FormControl>
                    <Textarea {...field} />
                  </FormControl>
                  <FormDescription>
                    Shared only with the certified <strong>Assessor</strong>{" "}
                    selected by the <strong>Matcher</strong>.
                  </FormDescription>
                  <FormMessage />
                </FormItem>
              )}
            />

            <div className="flex flex-col gap-3 pt-1 md:col-span-2 sm:flex-row sm:items-center sm:justify-between">
              <FormField
                control={form.control}
                name="attachRegistryCredentialProof"
                render={({ field }) => (
                  <FormItem className="flex flex-row items-center gap-2.5 space-y-0">
                    <FormControl>
                      <Checkbox
                        checked={field.value}
                        onCheckedChange={field.onChange}
                      />
                    </FormControl>
                    <FormLabel className="font-normal">
                      Attach browser-generated Groth16 <strong>Registry</strong>{" "}
                      ownership <strong>Credential</strong> proof
                    </FormLabel>
                  </FormItem>
                )}
              />

              <FormField
                control={form.control}
                name="autoTriggerMatcher"
                render={({ field }) => (
                  <FormItem className="flex flex-row items-center gap-2.5 space-y-0">
                    <FormControl>
                      <Switch
                        checked={field.value}
                        onCheckedChange={field.onChange}
                      />
                    </FormControl>
                    <FormLabel className="font-normal">
                      Request immediate <strong>Matcher</strong> assignment
                    </FormLabel>
                  </FormItem>
                )}
              />
            </div>

            {createJobMutation.isSuccess && createJobMutation.data && (
              <div className="md:col-span-2">
                <Alert variant="green">
                  <AlertTitle>
                    Job {createJobMutation.data.onChainJobId} Created & Synced:
                  </AlertTitle>
                  <AlertDescription>
                    Locked{" "}
                    <InlineCode>
                      {createJobMutation.data.escrowAmountMeurc}
                    </InlineCode>{" "}
                    in escrow (tx{" "}
                    <InlineCode>{createJobMutation.data.txHash}</InlineCode>).{" "}
                    <strong>Matcher</strong> status:{" "}
                    <strong>{createJobMutation.data.matcherStatus}</strong>.
                  </AlertDescription>
                </Alert>
              </div>
            )}
          </CardContent>

          <CardFooter className="mt-4 flex flex-wrap justify-end gap-3 border-t border-hairline-soft">
            <Button
              type="button"
              variant="secondary"
              onClick={() => form.reset()}
            >
              <MaterialIcon name="restart_alt" size="sm" />
              Reset Form
            </Button>
            <Button
              type="submit"
              variant="primary"
              disabled={createJobMutation.isPending}
            >
              <MaterialIcon name="verified_user" size="sm" filled />
              {createJobMutation.isPending
                ? "Generating ZK Proof & Locking mEURC..."
                : "Approve mEURC & Post Job"}
            </Button>
          </CardFooter>
        </form>
      </Form>
    </Card>
  );
}
