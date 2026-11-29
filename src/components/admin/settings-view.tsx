"use client";

import * as React from "react";
import { keccak256, toBytes } from "viem";
import { useAccount, usePublicClient, useReadContract, useReadContracts, useWalletClient } from "wagmi";
import {
  ASSET_CATEGORIES,
  Callout,
  CategoryTile,
  FilterTab,
  PageHeader,
  SectionCard,
  StatusBadge,
} from "@/components/domain";
import { PageContent, TopBar } from "@/components/shell";
import { Button } from "@/components/ui";
import { assessorRegistryAbi, getConfiguredAssessorRegistryAddress } from "@/lib/assessor-registry";
import { getConfiguredJobMarketAddress, jobMarketAbi } from "@/lib/job-market";
import type { ServerEddsaKeyStatus, ServerEddsaKeys } from "@/server/admin-settings";
import { getServerEddsaKeysAction } from "@/server/actions/admin-settings";
import {
  WINDOW_PRESETS,
  adminSettingsTxErrorMessage,
  analyzeCategoryPrices,
  analyzePlatformSettings,
  formatCategoryPriceInput,
  formatDuration,
  formatEddsaKeyHex,
  formatFeeBps,
  formatMeurc,
  matchWindowPreset,
  parseDuration,
  parseFeePercent,
  sameEddsaKey,
  shortAddress,
  validateEddsaKeyPair,
  validateTreasuryAddress,
  type EddsaKeyCoords,
  type PlatformSettingsValues,
  type WindowKey,
  type WindowMode,
  type WindowValues,
} from "./logic";
import { ActionStatus, AdminField, FieldInput, TxLink } from "./ui";

const SUPER_ADMIN_ROLE = keccak256(toBytes("SUPER_ADMIN"));

const VEHICLE_CATEGORIES = ASSET_CATEGORIES.filter((c) => c.bit < 7);
const VESSEL_CATEGORIES = ASSET_CATEGORIES.filter((c) => c.bit >= 7);

const WINDOW_ROWS: { key: WindowKey; label: string; hint: string }[] = [
  { key: "wave", label: "Prozor vala", hint: "nakon toga ide sljedeći val Matchera" },
  { key: "accept", label: "Rok za prihvaćanje", hint: "zatim expireJob i povrat klijentu" },
  { key: "report", label: "Rok za izvještaj", hint: "zatim reclaimMissed" },
  { key: "autoRelease", label: "Automatska isplata", hint: "claimAutoRelease nakon izvještaja" },
];

const MODES: { mode: WindowMode; label: string }[] = [
  { mode: "demo", label: "Demo" },
  { mode: "production", label: "Produkcija" },
];

type SectionTxState =
  | { phase: "idle" }
  | { phase: "pending"; label: string }
  | { phase: "success"; label: string; hash: `0x${string}` }
  | { phase: "error"; message: string };

function readBigInt(entry: { status: string; result?: unknown } | undefined): bigint | null {
  return entry?.status === "success" && typeof entry.result === "bigint" ? entry.result : null;
}

function readAddress(entry: { status: string; result?: unknown } | undefined): `0x${string}` | null {
  return entry?.status === "success" && typeof entry.result === "string" ? (entry.result as `0x${string}`) : null;
}

function shortKeyDisplay(hex: string): string {
  return hex.length > 20 ? `${hex.slice(0, 10)}…${hex.slice(-8)}` : hex;
}

export function SettingsView() {
  const jobMarket = getConfiguredJobMarketAddress();
  const assessorRegistry = getConfiguredAssessorRegistryAddress();
  const { address, isConnected } = useAccount();
  const publicClient = usePublicClient();
  const { data: walletClient } = useWalletClient();

  const jobMarketContracts = React.useMemo(() => {
    if (!jobMarket) return [];
    return [
      { address: jobMarket, abi: jobMarketAbi, functionName: "feeBps" as const },
      { address: jobMarket, abi: jobMarketAbi, functionName: "treasury" as const },
      { address: jobMarket, abi: jobMarketAbi, functionName: "waveWindow" as const },
      { address: jobMarket, abi: jobMarketAbi, functionName: "acceptWindow" as const },
      { address: jobMarket, abi: jobMarketAbi, functionName: "reportWindow" as const },
      { address: jobMarket, abi: jobMarketAbi, functionName: "autoReleaseWindow" as const },
      { address: jobMarket, abi: jobMarketAbi, functionName: "registryAx" as const },
      { address: jobMarket, abi: jobMarketAbi, functionName: "registryAy" as const },
      ...ASSET_CATEGORIES.map((c) => ({
        address: jobMarket,
        abi: jobMarketAbi,
        functionName: "categoryPrice" as const,
        args: [c.bit] as const,
      })),
    ];
  }, [jobMarket]);

  const assessorRegistryContracts = React.useMemo(() => {
    if (!assessorRegistry) return [];
    return [
      { address: assessorRegistry, abi: assessorRegistryAbi, functionName: "issuerAx" as const },
      { address: assessorRegistry, abi: assessorRegistryAbi, functionName: "issuerAy" as const },
    ];
  }, [assessorRegistry]);

  const jobMarketReads = useReadContracts({
    contracts: jobMarketContracts,
    query: { enabled: Boolean(jobMarket) },
  });

  const assessorRegistryReads = useReadContracts({
    contracts: assessorRegistryContracts,
    query: { enabled: Boolean(assessorRegistry) },
  });

  const jobMarketAdminRead = useReadContract({
    address: jobMarket ?? undefined,
    abi: jobMarketAbi,
    functionName: "hasRole",
    args: address ? [SUPER_ADMIN_ROLE, address] : undefined,
    query: { enabled: Boolean(jobMarket && address) },
  });

  const assessorRegistryAdminRead = useReadContract({
    address: assessorRegistry ?? undefined,
    abi: assessorRegistryAbi,
    functionName: "hasRole",
    args: address ? [SUPER_ADMIN_ROLE, address] : undefined,
    query: { enabled: Boolean(assessorRegistry && address) },
  });

  const isJobMarketAdmin = jobMarketAdminRead.data === true;
  const isAssessorRegistryAdmin = assessorRegistryAdminRead.data === true;
  const roleChecksLoading =
    Boolean(address) &&
    ((Boolean(jobMarket) && jobMarketAdminRead.isLoading) ||
      (Boolean(assessorRegistry) && assessorRegistryAdminRead.isLoading));

  // Server EdDSA public keys (via SUPER_ADMIN-gated Server Action)
  const [serverKeys, setServerKeys] = React.useState<ServerEddsaKeys | null>(null);
  const [serverKeysError, setServerKeysError] = React.useState<string | null>(null);
  const [serverKeysLoading, setServerKeysLoading] = React.useState(false);

  const loadServerKeys = React.useCallback(async () => {
    setServerKeysLoading(true);
    setServerKeysError(null);
    const result = await getServerEddsaKeysAction();
    if (!result.ok) {
      setServerKeys(null);
      setServerKeysError(
        result.status === 401
          ? "Za usporedbu s ključevima poslužitelja prijavite se novčanikom (SIWE) kao super admin."
          : result.status === 403
            ? "Prijavljena SIWE adresa nema ulogu SUPER_ADMIN za čitanje ključeva poslužitelja."
            : result.error
      );
    } else {
      setServerKeys(result.keys);
    }
    setServerKeysLoading(false);
  }, []);

  React.useEffect(() => {
    void loadServerKeys();
  }, [loadServerKeys, address]);

  // Derived live on-chain snapshots
  const onChainSettings = React.useMemo<PlatformSettingsValues | null>(() => {
    const data = jobMarketReads.data;
    if (!data) return null;
    const feeBps = readBigInt(data[0]);
    const treasury = readAddress(data[1]);
    const wave = readBigInt(data[2]);
    const accept = readBigInt(data[3]);
    const report = readBigInt(data[4]);
    const autoRelease = readBigInt(data[5]);
    if (
      feeBps === null ||
      treasury === null ||
      wave === null ||
      accept === null ||
      report === null ||
      autoRelease === null
    ) {
      return null;
    }
    return {
      fee: formatFeeBps(Number(feeBps)),
      treasury,
      windows: {
        wave: formatDuration(wave),
        accept: formatDuration(accept),
        report: formatDuration(report),
        autoRelease: formatDuration(autoRelease),
      },
    };
  }, [jobMarketReads.data]);

  const onChainPrices = React.useMemo<Record<number, bigint> | null>(() => {
    const data = jobMarketReads.data;
    if (!data || data.length < 8 + ASSET_CATEGORIES.length) return null;
    const prices: Record<number, bigint> = {};
    for (let i = 0; i < ASSET_CATEGORIES.length; i++) {
      const value = readBigInt(data[8 + i]);
      if (value === null) return null;
      prices[ASSET_CATEGORIES[i].bit] = value;
    }
    return prices;
  }, [jobMarketReads.data]);

  const onChainPriceInputs = React.useMemo<Record<number, string> | null>(() => {
    if (!onChainPrices) return null;
    const map: Record<number, string> = {};
    for (const cat of ASSET_CATEGORIES) {
      map[cat.bit] = formatCategoryPriceInput(onChainPrices[cat.bit]);
    }
    return map;
  }, [onChainPrices]);

  const onChainRegistryKey = React.useMemo<EddsaKeyCoords | null>(() => {
    const data = jobMarketReads.data;
    if (!data) return null;
    const ax = readBigInt(data[6]);
    const ay = readBigInt(data[7]);
    return ax !== null && ay !== null ? { ax, ay } : null;
  }, [jobMarketReads.data]);

  const onChainIssuerKey = React.useMemo<EddsaKeyCoords | null>(() => {
    const data = assessorRegistryReads.data;
    if (!data) return null;
    const ax = readBigInt(data[0]);
    const ay = readBigInt(data[1]);
    return ax !== null && ay !== null ? { ax, ay } : null;
  }, [assessorRegistryReads.data]);

  // Local editable drafts (null = displaying live on-chain snapshot)
  const [feeDraft, setFeeDraft] = React.useState<{ fee: string; treasury: string } | null>(null);
  const [windowsDraft, setWindowsDraft] = React.useState<WindowValues | null>(null);
  const [priceDrafts, setPriceDrafts] = React.useState<Record<number, string> | null>(null);
  const [issuerDraft, setIssuerDraft] = React.useState<{ ax: string; ay: string }>({ ax: "", ay: "" });
  const [registryDraft, setRegistryDraft] = React.useState<{ ax: string; ay: string }>({ ax: "", ay: "" });

  // Per-section transaction status
  const [pricesTx, setPricesTx] = React.useState<SectionTxState>({ phase: "idle" });
  const [feeTx, setFeeTx] = React.useState<SectionTxState>({ phase: "idle" });
  const [windowsTx, setWindowsTx] = React.useState<SectionTxState>({ phase: "idle" });
  const [issuerKeyTx, setIssuerKeyTx] = React.useState<SectionTxState>({ phase: "idle" });
  const [registryKeyTx, setRegistryKeyTx] = React.useState<SectionTxState>({ phase: "idle" });
  const [refreshing, setRefreshing] = React.useState(false);

  const anyPending =
    pricesTx.phase === "pending" ||
    feeTx.phase === "pending" ||
    windowsTx.phase === "pending" ||
    issuerKeyTx.phase === "pending" ||
    registryKeyTx.phase === "pending";

  const refetchAll = async () => {
    if (refreshing || anyPending) return;
    setRefreshing(true);
    try {
      await Promise.all([
        jobMarketReads.refetch(),
        assessorRegistryReads.refetch(),
        address ? jobMarketAdminRead.refetch() : Promise.resolve(),
        address ? assessorRegistryAdminRead.refetch() : Promise.resolve(),
        loadServerKeys(),
      ]);
    } finally {
      setRefreshing(false);
    }
  };

  // Current displayed values & analyses
  const currentFeeValues = feeDraft ?? {
    fee: onChainSettings?.fee ?? "",
    treasury: onChainSettings?.treasury ?? "",
  };
  const currentWindowValues = windowsDraft ??
    onChainSettings?.windows ?? { wave: "", accept: "", report: "", autoRelease: "" };

  const settingsAnalysis = React.useMemo(() => {
    if (!onChainSettings) return null;
    return analyzePlatformSettings(
      {
        fee: currentFeeValues.fee,
        treasury: currentFeeValues.treasury,
        windows: currentWindowValues,
      },
      onChainSettings
    );
  }, [currentFeeValues.fee, currentFeeValues.treasury, currentWindowValues, onChainSettings]);

  const activeMode = onChainSettings ? matchWindowPreset(currentWindowValues) : null;

  const currentPriceInputs = priceDrafts ?? onChainPriceInputs ?? {};
  const pricesAnalysis = React.useMemo(() => {
    if (!onChainPrices) return null;
    return analyzeCategoryPrices(currentPriceInputs, onChainPrices);
  }, [currentPriceInputs, onChainPrices]);

  const canWriteJobMarket = Boolean(isConnected && walletClient && publicClient && jobMarket && isJobMarketAdmin);
  const canWriteAssessorRegistry = Boolean(
    isConnected && walletClient && publicClient && assessorRegistry && isAssessorRegistryAdmin
  );

  // Transaction helpers
  const saveCategoryPrices = async () => {
    if (!canWriteJobMarket || !walletClient || !publicClient || !jobMarket) return;
    if (!pricesAnalysis || !pricesAnalysis.canSave || pricesTx.phase === "pending") return;

    const categories = pricesAnalysis.changes.map((c) => c.category);
    const prices = pricesAnalysis.changes.map((c) => c.price);
    setPricesTx({ phase: "pending", label: `setCategoryPrices (${categories.length} kat.)` });
    try {
      const { request } = await publicClient.simulateContract({
        address: jobMarket,
        abi: jobMarketAbi,
        functionName: "setCategoryPrices",
        args: [categories, prices],
        account: walletClient.account,
      });
      const hash = await walletClient.writeContract(request);
      const receipt = await publicClient.waitForTransactionReceipt({ hash });
      if (receipt.status !== "success") throw new Error("Transakcija setCategoryPrices nije uspjela na lancu.");
      await jobMarketReads.refetch();
      setPriceDrafts(null);
      setPricesTx({
        phase: "success",
        label: `Cjenik je ažuriran na lancu (${categories.length} kategorija).`,
        hash,
      });
    } catch (err) {
      setPricesTx({ phase: "error", message: adminSettingsTxErrorMessage(err) });
    }
  };

  const saveFee = async () => {
    if (!canWriteJobMarket || !walletClient || !publicClient || !jobMarket) return;
    if (!settingsAnalysis || !settingsAnalysis.feeDirty || feeTx.phase === "pending") return;

    const fee = parseFeePercent(currentFeeValues.fee);
    const treasury = validateTreasuryAddress(currentFeeValues.treasury);
    if (!fee.ok || !treasury.ok) return;

    setFeeTx({ phase: "pending", label: "setFee" });
    try {
      const { request } = await publicClient.simulateContract({
        address: jobMarket,
        abi: jobMarketAbi,
        functionName: "setFee",
        args: [BigInt(fee.value), treasury.value],
        account: walletClient.account,
      });
      const hash = await walletClient.writeContract(request);
      const receipt = await publicClient.waitForTransactionReceipt({ hash });
      if (receipt.status !== "success") throw new Error("Transakcija setFee nije uspjela na lancu.");
      await jobMarketReads.refetch();
      setFeeDraft(null);
      setFeeTx({
        phase: "success",
        label: `Naknada (${formatFeeBps(fee.value)}) i treasury adresa spremljeni su na lanac.`,
        hash,
      });
    } catch (err) {
      setFeeTx({ phase: "error", message: adminSettingsTxErrorMessage(err) });
    }
  };

  const saveWindows = async () => {
    if (!canWriteJobMarket || !walletClient || !publicClient || !jobMarket) return;
    if (!settingsAnalysis || !settingsAnalysis.windowsDirty || windowsTx.phase === "pending") return;

    const wave = parseDuration(currentWindowValues.wave);
    const accept = parseDuration(currentWindowValues.accept);
    const report = parseDuration(currentWindowValues.report);
    const autoRelease = parseDuration(currentWindowValues.autoRelease);
    if (!wave.ok || !accept.ok || !report.ok || !autoRelease.ok) return;

    setWindowsTx({ phase: "pending", label: "setWindows" });
    try {
      const { request } = await publicClient.simulateContract({
        address: jobMarket,
        abi: jobMarketAbi,
        functionName: "setWindows",
        args: [BigInt(wave.value), BigInt(accept.value), BigInt(report.value), BigInt(autoRelease.value)],
        account: walletClient.account,
      });
      const hash = await walletClient.writeContract(request);
      const receipt = await publicClient.waitForTransactionReceipt({ hash });
      if (receipt.status !== "success") throw new Error("Transakcija setWindows nije uspjela na lancu.");
      await jobMarketReads.refetch();
      setWindowsDraft(null);
      setWindowsTx({
        phase: "success",
        label: "Vremenski prozori spremljeni su na lanac. Vrijede za nove poslove.",
        hash,
      });
    } catch (err) {
      setWindowsTx({ phase: "error", message: adminSettingsTxErrorMessage(err) });
    }
  };

  const rotateIssuerKey = async (ax: bigint, ay: bigint) => {
    if (!canWriteAssessorRegistry || !walletClient || !publicClient || !assessorRegistry) return;
    if (issuerKeyTx.phase === "pending") return;

    setIssuerKeyTx({ phase: "pending", label: "setIssuerPublicKey" });
    try {
      const { request } = await publicClient.simulateContract({
        address: assessorRegistry,
        abi: assessorRegistryAbi,
        functionName: "setIssuerPublicKey",
        args: [ax, ay],
        account: walletClient.account,
      });
      const hash = await walletClient.writeContract(request);
      const receipt = await publicClient.waitForTransactionReceipt({ hash });
      if (receipt.status !== "success") throw new Error("Transakcija setIssuerPublicKey nije uspjela na lancu.");
      await assessorRegistryReads.refetch();
      setIssuerDraft({ ax: "", ay: "" });
      setIssuerKeyTx({
        phase: "success",
        label: "Javni ključ Izdavatelja (Issuer) ažuriran je na ugovoru AssessorRegistry.",
        hash,
      });
    } catch (err) {
      setIssuerKeyTx({ phase: "error", message: adminSettingsTxErrorMessage(err) });
    }
  };

  const rotateRegistryKey = async (ax: bigint, ay: bigint) => {
    if (!canWriteJobMarket || !walletClient || !publicClient || !jobMarket) return;
    if (registryKeyTx.phase === "pending") return;

    setRegistryKeyTx({ phase: "pending", label: "setRegistryPublicKey" });
    try {
      const { request } = await publicClient.simulateContract({
        address: jobMarket,
        abi: jobMarketAbi,
        functionName: "setRegistryPublicKey",
        args: [ax, ay],
        account: walletClient.account,
      });
      const hash = await walletClient.writeContract(request);
      const receipt = await publicClient.waitForTransactionReceipt({ hash });
      if (receipt.status !== "success") throw new Error("Transakcija setRegistryPublicKey nije uspjela na lancu.");
      await jobMarketReads.refetch();
      setRegistryDraft({ ax: "", ay: "" });
      setRegistryKeyTx({
        phase: "success",
        label: "Javni ključ Registra ažuriran je na ugovoru JobMarket.",
        hash,
      });
    } catch (err) {
      setRegistryKeyTx({ phase: "error", message: adminSettingsTxErrorMessage(err) });
    }
  };

  const feeValid = Boolean(settingsAnalysis && !settingsAnalysis.errors.fee && !settingsAnalysis.errors.treasury);
  const feeCanSave = Boolean(canWriteJobMarket && settingsAnalysis?.feeDirty && feeValid && feeTx.phase !== "pending");
  const windowsValid = Boolean(settingsAnalysis && Object.keys(settingsAnalysis.errors.windows).length === 0);
  const windowsCanSave = Boolean(
    canWriteJobMarket && settingsAnalysis?.windowsDirty && windowsValid && windowsTx.phase !== "pending"
  );
  const pricesCanSave = Boolean(canWriteJobMarket && pricesAnalysis?.canSave && pricesTx.phase !== "pending");

  const contractMissing = !jobMarket || !assessorRegistry;
  const readError = jobMarketReads.error || assessorRegistryReads.error;
  const loadingChain = jobMarketReads.isLoading || assessorRegistryReads.isLoading;

  return (
    <>
      <TopBar
        breadcrumb={[{ label: "Super admin", href: "/admin" }, { label: "Postavke platforme" }]}
        actions={
          <Button variant="secondary" onClick={refetchAll} aria-disabled={refreshing || anyPending || undefined}>
            {refreshing ? "Osvježavanje…" : "Osvježi s lanca"}
          </Button>
        }
      />
      <PageContent>
        <PageHeader
          title="Postavke platforme"
          description="Konfiguracija ugovora JobMarket i AssessorRegistry na lancu. Promjene cjenika, naknade i vremenskih prozora vrijede samo za poslove objavljene nakon spremanja."
        />

        {contractMissing ? (
          <Callout tone="danger" title="Adrese ugovora nisu konfigurirane">
            Provjerite da su varijable <code>NEXT_PUBLIC_JOB_MARKET_ADDRESS</code> i{" "}
            <code>NEXT_PUBLIC_ASSESSOR_REGISTRY_ADDRESS</code> postavljene u okruženju aplikacije.
          </Callout>
        ) : null}

        {!isConnected || !address ? (
          <Callout tone="warning" title="Novčanik nije spojen">
            Spojite novčanik s ulogom <code>SUPER_ADMIN</code> kako biste mogli spremati promjene na lanac. Trenutne
            vrijednosti ugovora prikazuju se samo za čitanje.
          </Callout>
        ) : !roleChecksLoading && !isJobMarketAdmin && !isAssessorRegistryAdmin ? (
          <Callout tone="danger" title="Nedovoljne ovlasti">
            Povezani novčanik ({shortAddress(address)}) nema ulogu <code>SUPER_ADMIN</code> na ugovorima{" "}
            <code>JobMarket</code> ni <code>AssessorRegistry</code>. Sve akcije spremanja su onemogućene.
          </Callout>
        ) : !roleChecksLoading && (!isJobMarketAdmin || !isAssessorRegistryAdmin) ? (
          <Callout tone="warning" title="Djelomične ovlasti">
            Novčanik ({shortAddress(address)}) ima ulogu <code>SUPER_ADMIN</code> samo na ugovoru{" "}
            <code>{isJobMarketAdmin ? "JobMarket" : "AssessorRegistry"}</code>. Postavke drugog ugovora ostaju
            zaključane.
          </Callout>
        ) : null}

        {readError ? (
          <ActionStatus state="error">
            Učitavanje stanja s lanca nije uspjelo: {adminSettingsTxErrorMessage(readError)}
          </ActionStatus>
        ) : null}

        {loadingChain && !onChainSettings ? (
          <p className="type-body-xs text-mute">Učitavam trenutne postavke s lanca…</p>
        ) : null}

        {/* Sekcija 1: Cjenik po kategoriji */}
        <SectionCard
          title="Cjenik po kategoriji"
          description="Cijena procjene u mEURC zaključana u escrowu pri objavi posla. Sve promijenjene kategorije šalju se jednom transakcijom setCategoryPrices."
        >
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <CategoryPriceGroup
              title="Vozila (0–6)"
              categories={VEHICLE_CATEGORIES}
              inputs={currentPriceInputs}
              saved={onChainPrices}
              errors={pricesAnalysis?.errors ?? {}}
              disabled={!canWriteJobMarket || pricesTx.phase === "pending" || !onChainPrices}
              onChange={(bit, val) => {
                setPriceDrafts((prev) => ({ ...(prev ?? onChainPriceInputs ?? {}), [bit]: val }));
                if (pricesTx.phase === "success" || pricesTx.phase === "error") setPricesTx({ phase: "idle" });
              }}
            />
            <CategoryPriceGroup
              title="Plovila (7–13)"
              categories={VESSEL_CATEGORIES}
              inputs={currentPriceInputs}
              saved={onChainPrices}
              errors={pricesAnalysis?.errors ?? {}}
              disabled={!canWriteJobMarket || pricesTx.phase === "pending" || !onChainPrices}
              onChange={(bit, val) => {
                setPriceDrafts((prev) => ({ ...(prev ?? onChainPriceInputs ?? {}), [bit]: val }));
                if (pricesTx.phase === "success" || pricesTx.phase === "error") setPricesTx({ phase: "idle" });
              }}
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-hairline-soft pt-3">
            <span className="type-caption-sm text-mute">
              {pricesAnalysis && pricesAnalysis.changes.length > 0
                ? `Promijenjeno kategorija: ${pricesAnalysis.changes.length}`
                : "Sve kategorije odgovaraju cijenama na lancu."}
            </span>
            <div className="flex flex-wrap items-center gap-2">
              <Button
                variant="secondary"
                onClick={() => {
                  if (!pricesAnalysis?.dirty || pricesTx.phase === "pending") return;
                  setPriceDrafts(null);
                  setPricesTx({ phase: "idle" });
                }}
                aria-disabled={!pricesAnalysis?.dirty || pricesTx.phase === "pending" || undefined}
              >
                Odbaci
              </Button>
              <Button
                onClick={saveCategoryPrices}
                aria-disabled={!pricesCanSave || undefined}
                title={
                  !canWriteJobMarket
                    ? "Potrebna je uloga SUPER_ADMIN na ugovoru JobMarket."
                    : (pricesAnalysis?.disabledReason ?? undefined)
                }
              >
                {pricesTx.phase === "pending"
                  ? "Spremanje…"
                  : pricesAnalysis && pricesAnalysis.changes.length > 0
                    ? `Spremi cjenik (${pricesAnalysis.changes.length})`
                    : "Spremi cjenik"}
              </Button>
            </div>
          </div>

          {pricesAnalysis?.dirty && !pricesAnalysis.valid ? (
            <ActionStatus state="error">{pricesAnalysis.disabledReason}</ActionStatus>
          ) : (
            <TxStatusBanner state={pricesTx} />
          )}
        </SectionCard>

        {/* Sekcija 2 & 3: Naknada platforme i treasury + Vremenski prozori */}
        <div className="grid w-full grid-cols-1 gap-4 lg:grid-cols-2 lg:items-start">
          <SectionCard
            title="Naknada platforme i treasury"
            description="Postotak naknade (0–20 %) i adresa primatelja naknade na ugovoru JobMarket."
          >
            <AdminField
              id="settings-fee"
              label="Naknada platforme"
              helper="Naplaćuje se samo pri isplati procjenitelju, nikad pri povratu klijentu."
              error={settingsAnalysis?.errors.fee}
              value={currentFeeValues.fee}
              inputMode="decimal"
              placeholder="10 %"
              onChange={(e) => {
                setFeeDraft({ ...currentFeeValues, fee: e.target.value });
                if (feeTx.phase === "success" || feeTx.phase === "error") setFeeTx({ phase: "idle" });
              }}
              disabled={!canWriteJobMarket || feeTx.phase === "pending" || !onChainSettings}
            />
            <AdminField
              id="settings-treasury"
              label="Treasury adresa"
              helper="Adresa na koju ugovor JobMarket prenosi naplaćenu naknadu u mEURC."
              error={settingsAnalysis?.errors.treasury}
              value={currentFeeValues.treasury}
              placeholder="0x…"
              autoComplete="off"
              spellCheck={false}
              onChange={(e) => {
                setFeeDraft({ ...currentFeeValues, treasury: e.target.value });
                if (feeTx.phase === "success" || feeTx.phase === "error") setFeeTx({ phase: "idle" });
              }}
              disabled={!canWriteJobMarket || feeTx.phase === "pending" || !onChainSettings}
            />

            <div className="flex flex-wrap items-center justify-end gap-2 border-t border-hairline-soft pt-3">
              <Button
                variant="secondary"
                onClick={() => {
                  if (!settingsAnalysis?.feeDirty || feeTx.phase === "pending") return;
                  setFeeDraft(null);
                  setFeeTx({ phase: "idle" });
                }}
                aria-disabled={!settingsAnalysis?.feeDirty || feeTx.phase === "pending" || undefined}
              >
                Odbaci
              </Button>
              <Button
                onClick={saveFee}
                aria-disabled={!feeCanSave || undefined}
                title={
                  !canWriteJobMarket
                    ? "Potrebna je uloga SUPER_ADMIN na ugovoru JobMarket."
                    : !settingsAnalysis?.feeDirty
                      ? "Nema promjena naknade ili treasury adrese."
                      : !feeValid
                        ? "Ispravite naknadu ili treasury adresu prije spremanja."
                        : undefined
                }
              >
                {feeTx.phase === "pending" ? "Spremanje…" : "Spremi naknadu"}
              </Button>
            </div>
            <TxStatusBanner state={feeTx} />
          </SectionCard>

          <SectionCard
            title="Vremenski prozori"
            description="Rokovi ugovora JobMarket i valova Matchera (od 1 min do 30 dana). Za demo žiriju koristite kratke prozore."
          >
            <div className="flex flex-wrap gap-1" role="group" aria-label="Predložak prozora">
              {MODES.map((m) => (
                <FilterTab
                  key={m.mode}
                  label={m.label}
                  active={activeMode === m.mode}
                  onClick={() => {
                    if (!canWriteJobMarket || windowsTx.phase === "pending" || !onChainSettings) return;
                    setWindowsDraft({ ...WINDOW_PRESETS[m.mode] });
                    if (windowsTx.phase === "success" || windowsTx.phase === "error") setWindowsTx({ phase: "idle" });
                  }}
                />
              ))}
            </div>

            <div className="flex flex-col">
              {WINDOW_ROWS.map((row) => {
                const error = settingsAnalysis?.errors.windows[row.key];
                const id = `settings-window-${row.key}`;
                return (
                  <div
                    key={row.key}
                    className="flex w-full flex-col gap-2 border-b border-hairline-soft py-2 sm:flex-row sm:items-center sm:gap-4"
                  >
                    <div className="flex min-w-0 flex-1 flex-col">
                      <label htmlFor={id} className="type-body-xs text-ink">
                        {row.label}
                      </label>
                      <span id={`${id}-hint`} className="type-caption-sm text-mute">
                        Demo: {WINDOW_PRESETS.demo[row.key]} · Produkcija: {WINDOW_PRESETS.production[row.key]} ·{" "}
                        {row.hint}
                      </span>
                      {error ? (
                        <span id={`${id}-error`} className="type-caption-sm text-accent-red">
                          {error}
                        </span>
                      ) : null}
                    </div>
                    <FieldInput
                      id={id}
                      error={error}
                      value={currentWindowValues[row.key]}
                      aria-describedby={`${id}-hint${error ? ` ${id}-error` : ""}`}
                      onChange={(e) => {
                        setWindowsDraft({ ...currentWindowValues, [row.key]: e.target.value });
                        if (windowsTx.phase === "success" || windowsTx.phase === "error") {
                          setWindowsTx({ phase: "idle" });
                        }
                      }}
                      disabled={!canWriteJobMarket || windowsTx.phase === "pending" || !onChainSettings}
                      className="sm:w-[160px] sm:shrink-0"
                    />
                  </div>
                );
              })}
            </div>

            <div className="flex flex-wrap items-center justify-end gap-2 pt-2">
              <Button
                variant="secondary"
                onClick={() => {
                  if (!settingsAnalysis?.windowsDirty || windowsTx.phase === "pending") return;
                  setWindowsDraft(null);
                  setWindowsTx({ phase: "idle" });
                }}
                aria-disabled={!settingsAnalysis?.windowsDirty || windowsTx.phase === "pending" || undefined}
              >
                Odbaci
              </Button>
              <Button
                onClick={saveWindows}
                aria-disabled={!windowsCanSave || undefined}
                title={
                  !canWriteJobMarket
                    ? "Potrebna je uloga SUPER_ADMIN na ugovoru JobMarket."
                    : !settingsAnalysis?.windowsDirty
                      ? "Nema promjena vremenskih prozora."
                      : !windowsValid
                        ? "Ispravite označene prozore prije spremanja."
                        : undefined
                }
              >
                {windowsTx.phase === "pending" ? "Spremanje…" : "Spremi prozore"}
              </Button>
            </div>
            <TxStatusBanner state={windowsTx} />
          </SectionCard>
        </div>

        {/* Sekcija 4: Rotacija EdDSA javnih ključeva (Issuer & Registar) */}
        <SectionCard
          title="Rotacija EdDSA javnih ključeva (Issuer i Registar)"
          description="BabyJubJub javni ključevi kojima ugovori AssessorRegistry i JobMarket provjeravaju ZK dokaze vjerodajnica."
        >
          <Callout tone="warning" title="Uskladite privatne ključeve na poslužitelju">
            Privatni ključevi u datoteci <code>.env</code> (<code>ISSUER_EDDSA_PRIVATE_KEY</code> i{" "}
            <code>REGISTRY_EDDSA_PRIVATE_KEY</code>) moraju odgovarati javnim ključevima zapisanim na lancu. Ako se ne
            podudaraju, nove vjerodajnice koje potpiše poslužitelj neće proći ZK provjeru na lancu.
          </Callout>

          {serverKeysError ? (
            <ActionStatus state="error">{serverKeysError}</ActionStatus>
          ) : serverKeysLoading ? (
            <p className="type-caption-sm text-mute">Provjeravam EdDSA ključeve konfigurirane na poslužitelju…</p>
          ) : null}

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <EddsaKeyCard
              idPrefix="issuer-key"
              title="Ključ Izdavatelja (Issuer)"
              contractLabel="AssessorRegistry · setIssuerPublicKey"
              axLabel="issuerAx"
              ayLabel="issuerAy"
              onChain={onChainIssuerKey}
              server={serverKeys?.issuer ?? null}
              draft={issuerDraft}
              onDraftChange={(patch) => {
                setIssuerDraft((prev) => ({ ...prev, ...patch }));
                if (issuerKeyTx.phase === "success" || issuerKeyTx.phase === "error") setIssuerKeyTx({ phase: "idle" });
              }}
              canWrite={canWriteAssessorRegistry}
              tx={issuerKeyTx}
              onRotate={rotateIssuerKey}
              submitLabel="Rotiraj ključ Izdavatelja"
            />

            <EddsaKeyCard
              idPrefix="registry-key"
              title="Ključ Registra"
              contractLabel="JobMarket · setRegistryPublicKey"
              axLabel="registryAx"
              ayLabel="registryAy"
              onChain={onChainRegistryKey}
              server={serverKeys?.registry ?? null}
              draft={registryDraft}
              onDraftChange={(patch) => {
                setRegistryDraft((prev) => ({ ...prev, ...patch }));
                if (registryKeyTx.phase === "success" || registryKeyTx.phase === "error") {
                  setRegistryKeyTx({ phase: "idle" });
                }
              }}
              canWrite={canWriteJobMarket}
              tx={registryKeyTx}
              onRotate={rotateRegistryKey}
              submitLabel="Rotiraj ključ Registra"
            />
          </div>
        </SectionCard>
      </PageContent>
    </>
  );
}

function CategoryPriceGroup({
  title,
  categories,
  inputs,
  saved,
  errors,
  disabled,
  onChange,
}: {
  title: string;
  categories: readonly (typeof ASSET_CATEGORIES)[number][];
  inputs: Record<number, string>;
  saved: Record<number, bigint> | null;
  errors: Partial<Record<number, string>>;
  disabled: boolean;
  onChange: (bit: number, value: string) => void;
}) {
  return (
    <div className="flex flex-col">
      <h3 className="border-b border-hairline-soft pb-2 type-body-sm-strong text-ink">{title}</h3>
      {categories.map((cat) => {
        const id = `settings-price-${cat.bit}`;
        const error = errors[cat.bit];
        const savedMicro = saved?.[cat.bit];
        const savedText = savedMicro !== undefined ? formatMeurc(savedMicro) : "—";
        return (
          <div
            key={cat.bit}
            className="flex flex-col gap-2 border-b border-hairline-soft py-2.5 sm:flex-row sm:items-center sm:gap-3"
          >
            <div className="flex min-w-0 flex-1 items-center gap-2.5">
              <CategoryTile icon={cat.icon} />
              <div className="flex min-w-0 flex-1 flex-col">
                <label htmlFor={id} className="truncate type-body-xs text-ink">
                  {cat.label}
                  {cat.code ? <span className="ml-1 type-caption-sm text-mute">({cat.code})</span> : null}
                </label>
                <span id={`${id}-hint`} className="type-caption-sm text-mute">
                  Na lancu: {savedText}
                </span>
                {error ? (
                  <span id={`${id}-error`} className="type-caption-sm text-accent-red">
                    {error}
                  </span>
                ) : null}
              </div>
            </div>
            <div className="flex items-center gap-2 sm:shrink-0">
              <FieldInput
                id={id}
                error={error}
                inputMode="decimal"
                value={inputs[cat.bit] ?? ""}
                aria-describedby={`${id}-hint${error ? ` ${id}-error` : ""}`}
                onChange={(e) => onChange(cat.bit, e.target.value)}
                disabled={disabled}
                className="w-full sm:w-[116px]"
              />
              <span className="w-12 shrink-0 type-caption-sm text-mute">mEURC</span>
            </div>
          </div>
        );
      })}
    </div>
  );
}

function EddsaKeyCard({
  idPrefix,
  title,
  contractLabel,
  axLabel,
  ayLabel,
  onChain,
  server,
  draft,
  onDraftChange,
  canWrite,
  tx,
  onRotate,
  submitLabel,
}: {
  idPrefix: string;
  title: string;
  contractLabel: string;
  axLabel: string;
  ayLabel: string;
  onChain: EddsaKeyCoords | null;
  server: ServerEddsaKeyStatus | null;
  draft: { ax: string; ay: string };
  onDraftChange: (patch: Partial<{ ax: string; ay: string }>) => void;
  canWrite: boolean;
  tx: SectionTxState;
  onRotate: (ax: bigint, ay: bigint) => Promise<void>;
  submitLabel: string;
}) {
  const serverCoords: EddsaKeyCoords | null =
    server?.configured && server.ax && server.ay ? { ax: BigInt(server.ax), ay: BigInt(server.ay) } : null;

  const matchesServer = sameEddsaKey(onChain, serverCoords);
  const mismatchServer = Boolean(onChain && serverCoords && !matchesServer);
  const pending = tx.phase === "pending";

  const hasManualInput = draft.ax.trim() !== "" || draft.ay.trim() !== "";
  const manualValidation = hasManualInput ? validateEddsaKeyPair(draft.ax, draft.ay) : null;
  const manualSameAsChain =
    manualValidation?.valid && manualValidation.ax !== undefined && manualValidation.ay !== undefined
      ? sameEddsaKey(onChain, { ax: manualValidation.ax, ay: manualValidation.ay })
      : false;

  const canSyncServer = Boolean(canWrite && mismatchServer && serverCoords && !pending);
  const canSubmitManual = Boolean(
    canWrite &&
      manualValidation?.valid &&
      manualValidation.ax !== undefined &&
      manualValidation.ay !== undefined &&
      !manualSameAsChain &&
      !pending
  );

  return (
    <div className="flex flex-col gap-3 rounded-md border border-hairline-soft bg-surface-doc p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="flex flex-col">
          <h3 className="type-body-sm-strong text-ink">{title}</h3>
          <span className="type-caption-sm text-mute">{contractLabel}</span>
        </div>
        {onChain && serverCoords ? (
          <StatusBadge
            label={matchesServer ? "Usklađeno s poslužiteljem" : "Neusklađeno s poslužiteljem"}
            tone={matchesServer ? "success" : "danger"}
          />
        ) : (
          <StatusBadge label={server && !server.configured ? "Nedostaje u .env" : "Usporedba nedostupna"} tone="neutral" />
        )}
      </div>

      <div className="flex flex-col gap-1.5">
        <span className="type-caption-sm text-mute">Trenutno na lancu</span>
        <KeyCoordinateLine label={axLabel} value={onChain ? formatEddsaKeyHex(onChain.ax) : null} decimal={onChain?.ax.toString()} />
        <KeyCoordinateLine label={ayLabel} value={onChain ? formatEddsaKeyHex(onChain.ay) : null} decimal={onChain?.ay.toString()} />
      </div>

      <div className="flex flex-col gap-1.5">
        <span className="type-caption-sm text-mute">Konfigurirano na poslužitelju (.env)</span>
        {server?.configured && server.axHex && server.ayHex ? (
          <>
            <KeyCoordinateLine label={axLabel} value={server.axHex} decimal={server.ax ?? undefined} />
            <KeyCoordinateLine label={ayLabel} value={server.ayHex} decimal={server.ay ?? undefined} />
          </>
        ) : (
          <p className="type-caption-sm text-mute">
            {server?.error ?? "Nije učitano (potrebna SIWE prijava super admina)."}
          </p>
        )}
      </div>

      {mismatchServer && serverCoords ? (
        <Button
          onClick={() => {
            if (!canSyncServer) return;
            void onRotate(serverCoords.ax, serverCoords.ay);
          }}
          aria-disabled={!canSyncServer || undefined}
          title={!canWrite ? "Spojite novčanik s ulogom SUPER_ADMIN za ovaj ugovor." : undefined}
        >
          {pending ? "Sinkronizacija…" : "Uskladi ključ poslužitelja na lanac"}
        </Button>
      ) : null}

      <div className="flex flex-col gap-3 border-t border-hairline-soft pt-3">
        <div className="flex items-center justify-between gap-2">
          <span className="type-caption-sm text-mute">Ručni unos novih BN254 koordinata (decimalno ili 0x hex)</span>
          {server?.configured && server.ax && server.ay ? (
            <button
              type="button"
              disabled={!canWrite || pending}
              onClick={() => onDraftChange({ ax: server.ax ?? "", ay: server.ay ?? "" })}
              className="type-caption-sm text-link-teal hover:underline disabled:cursor-not-allowed disabled:opacity-50"
            >
              Popuni s poslužitelja
            </button>
          ) : null}
        </div>
        <AdminField
          id={`${idPrefix}-ax`}
          label={`Novi ${axLabel}`}
          error={manualValidation?.errors.ax}
          value={draft.ax}
          placeholder="0x… ili decimalni broj"
          autoComplete="off"
          spellCheck={false}
          disabled={!canWrite || pending}
          onChange={(e) => onDraftChange({ ax: e.target.value })}
        />
        <AdminField
          id={`${idPrefix}-ay`}
          label={`Novi ${ayLabel}`}
          error={manualValidation?.errors.ay ?? manualValidation?.errors.pair}
          value={draft.ay}
          placeholder="0x… ili decimalni broj"
          autoComplete="off"
          spellCheck={false}
          disabled={!canWrite || pending}
          onChange={(e) => onDraftChange({ ay: e.target.value })}
        />
        {manualSameAsChain ? (
          <p className="type-caption-sm text-mute">Uneseni ključ već je postavljen na lancu.</p>
        ) : null}
        <Button
          variant="secondary"
          onClick={() => {
            if (!canSubmitManual || manualValidation?.ax === undefined || manualValidation?.ay === undefined) return;
            void onRotate(manualValidation.ax, manualValidation.ay);
          }}
          aria-disabled={!canSubmitManual || undefined}
        >
          {pending ? "Rotacija…" : submitLabel}
        </Button>
      </div>

      <TxStatusBanner state={tx} />
    </div>
  );
}

function KeyCoordinateLine({ label, value, decimal }: { label: string; value: string | null; decimal?: string }) {
  const title = value && decimal ? `Hex: ${value}\nDecimal: ${decimal}` : (value ?? undefined);
  return (
    <code
      title={title}
      className="flex w-full items-center justify-between gap-2 rounded-sm bg-surface-soft px-3 py-1.5 type-code-xs text-ink"
    >
      <span className="text-mute">{label}</span>
      <span className="truncate">{value ? shortKeyDisplay(value) : "—"}</span>
    </code>
  );
}

function TxStatusBanner({ state }: { state: SectionTxState }) {
  if (state.phase === "idle") return null;
  if (state.phase === "pending") {
    return (
      <ActionStatus state="pending">
        Potpišite transakciju {state.label} u MetaMasku i pričekajte potvrdu na lancu…
      </ActionStatus>
    );
  }
  if (state.phase === "success") {
    return (
      <ActionStatus state="success">
        <span>{state.label}</span>
        <TxLink hash={state.hash} />
      </ActionStatus>
    );
  }
  return <ActionStatus state="error">{state.message}</ActionStatus>;
}
