import { VELES_PROJECT_NAME } from "@/lib";
import { ClientJobIntakeForm } from "@/components/client-job-intake-form";
import { MeurcFaucetCard } from "@/components/meurc-faucet-card";
import { SiweAuthPanel } from "@/components/siwe-auth-panel";
import { WalletStatusBar } from "@/components/wallet-status-bar";
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
  Alert,
  AlertDescription,
  AlertTitle,
  Avatar,
  AvatarFallback,
  Badge,
  Button,
  Card,
  CardDescription,
  CardTitle,
  CodeBlock,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
  HedgehogMascot,
  InlineCode,
  Input,
  Label,
  MaterialIcon,
  SearchInput,
  Separator,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from "@/components/ui";

const SAMPLE_JOBS = [
  {
    onChainJobId: "#JOB-1042",
    assetType: "Passenger Vehicle · ZG-4821-KP",
    icon: "directions_car",
    location: "45.8150° N, 15.9819° E (Zagreb)",
    escrowAmount: "450.00 mEURC",
    status: "OPEN",
    assessorCommitment: "Awaiting Matcher",
  },
  {
    onChainJobId: "#JOB-1039",
    assetType: "Motor Vessel · ST-904-M",
    icon: "sailing",
    location: "43.5081° N, 16.4402° E (Split)",
    escrowAmount: "1,200.00 mEURC",
    status: "MATCHED",
    assessorCommitment: "0x7f8c...3a91 (ZK Verified)",
  },
  {
    onChainJobId: "#JOB-1034",
    assetType: "Commercial Vehicle · RI-220-TR",
    icon: "local_shipping",
    location: "45.3271° N, 14.4422° E (Rijeka)",
    escrowAmount: "780.00 mEURC",
    status: "COMPLETED",
    assessorCommitment: "Assessment Report #AR-882",
  },
] as const;

export default function HomePage() {
  return (
    <div className="min-h-screen bg-canvas text-body">
      {/* Primary Navigation (56px, canvas background) */}
      <header className="sticky top-0 z-40 h-[56px] w-full border-b border-hairline bg-canvas">
        <div className="mx-auto flex h-full max-w-[1280px] items-center justify-between px-6">
          <div className="flex items-center gap-6">
            <a
              href="#top"
              className="flex items-center gap-2.5 text-ink focus:outline-none"
            >
              <HedgehogMascot pose="logo" />
              <span className="text-[18px] font-extrabold tracking-[-0.5px] text-ink">
                {VELES_PROJECT_NAME}
              </span>
              <Badge variant="promo">ProcjenaLink</Badge>
            </a>

            <nav
              aria-label="Primary"
              className="hidden md:flex items-center gap-5 type-body-strong text-ink"
            >
              <a
                href="#workbench"
                className="inline-flex items-center gap-1.5 hover:text-link-teal"
              >
                <MaterialIcon name="handyman" size="sm" />
                Workbench
              </a>
              <a
                href="#actors"
                className="inline-flex items-center gap-1.5 hover:text-link-teal"
              >
                <MaterialIcon name="groups" size="sm" />
                Protocol Actors
              </a>
              <a
                href="#docs"
                className="inline-flex items-center gap-1.5 hover:text-link-teal"
              >
                <MaterialIcon name="menu_book" size="sm" />
                ZK Docs
              </a>
              <a
                href="#escrow"
                className="inline-flex items-center gap-1.5 hover:text-link-teal"
              >
                <MaterialIcon name="payments" size="sm" />
                mEURC Tiers
              </a>
            </nav>
          </div>

          <div className="flex items-center gap-3">
            <span className="hidden sm:inline-flex items-center gap-1 type-body-xs text-mute">
              <MaterialIcon name="hub" size="xs" />
              Sepolia Testnet
            </span>
            <Dialog>
              <DialogTrigger asChild>
                <Button variant="primary" size="pill">
                  <MaterialIcon name="add_task" size="sm" filled />
                  Post a Job — mEURC
                </Button>
              </DialogTrigger>
              <DialogContent>
                <DialogHeader>
                  <DialogTitle>Post a Certified Damage Inspection Job</DialogTitle>
                  <DialogDescription>
                    Lock escrowed <InlineCode>mEURC</InlineCode> on Ethereum
                    Sepolia and verify your asset registration{" "}
                    <InlineCode>Credential</InlineCode> via Zero-Knowledge proof.
                  </DialogDescription>
                </DialogHeader>
                <div className="grid gap-4 py-2">
                  <div className="grid gap-1.5">
                    <Label htmlFor="modal-region">Incident Coordinates</Label>
                    <Input
                      id="modal-region"
                      defaultValue="45.8150, 15.9819 (Zagreb)"
                    />
                  </div>
                  <div className="grid gap-1.5">
                    <Label htmlFor="modal-escrow">Escrow Deposit (mEURC)</Label>
                    <Input id="modal-escrow" defaultValue="450.00" />
                  </div>
                </div>
                <DialogFooter>
                  <Button variant="secondary">Save Draft</Button>
                  <Button variant="primary">
                    <MaterialIcon name="lock" size="sm" filled />
                    Generate Proof & Lock mEURC
                  </Button>
                </DialogFooter>
              </DialogContent>
            </Dialog>
          </div>
        </div>
      </header>

      {/* Secondary Sub-Nav Strip (40px, surface-soft background) */}
      <div className="h-[40px] w-full border-b border-hairline bg-surface-soft">
        <div className="mx-auto flex h-full max-w-[1280px] items-center justify-between px-6 type-body-xs text-body">
          <div className="flex items-center gap-4 overflow-x-auto whitespace-nowrap">
            <span className="inline-flex items-center gap-1 type-utility-xs text-ink">
              <MaterialIcon name="verified" size="xs" filled />
              PROTOCOL STATUS
            </span>
            <span>·</span>
            <span>Circom Groth16 Verifiers Active</span>
            <span className="hidden sm:inline">·</span>
            <span className="hidden sm:inline">
              Poseidon + BabyJubJub EdDSA Credentials
            </span>
            <span className="hidden md:inline">·</span>
            <span className="hidden md:inline">
              React Query + React Hook Form Ready
            </span>
          </div>
          <a
            href="#docs"
            className="hidden sm:inline-flex items-center gap-1 font-semibold text-ink hover:text-link-teal"
          >
            Read architecture spec
            <MaterialIcon name="arrow_forward" size="xs" />
          </a>
        </div>
      </div>

      {/* Main Content Container (80px section rhythm on continuous cream canvas) */}
      <main
        id="top"
        className="mx-auto max-w-[1280px] space-y-[80px] px-6 py-[80px]"
      >
        {/* Hero Section */}
        <section className="grid grid-cols-1 items-start gap-8 lg:grid-cols-12">
          <div className="space-y-5 lg:col-span-7">
            <div className="flex items-center gap-2.5">
              <Badge variant="uppercase">
                ZERO-KNOWLEDGE DAMAGE ASSESSMENT
              </Badge>
              <Badge variant="success">
                <MaterialIcon name="bolt" size="xs" className="mr-0.5" />
                Groth16 Ready
              </Badge>
            </div>

            <h1 className="type-display-xl max-w-[26ch]">
              Certified vehicle and vessel damage inspection with private{" "}
              Assessor Credentials.
            </h1>

            <p className="type-body-md max-w-[64ch] text-body">
              <strong>{VELES_PROJECT_NAME} (ProcjenaLink)</strong> connects any{" "}
              <strong>Client</strong> reporting vehicle or maritime damage with a
              certified <strong>Assessor</strong> verified in zero knowledge.{" "}
              The <strong>Issuer</strong> and <strong>Registry</strong> sign
              BabyJubJub EdDSA attestations off-chain while the{" "}
              <strong>Matcher</strong> assigns open <strong>Jobs</strong> and
              settles escrowed <InlineCode>mEURC</InlineCode> upon{" "}
              <strong>Assessment Report</strong> completion.
            </p>

            <div className="flex flex-wrap items-center gap-3 pt-2">
              <Button variant="primary" asChild>
                <a href="#workbench">
                  <MaterialIcon name="assignment_add" size="sm" filled />
                  Open Protocol Workbench
                </a>
              </Button>
              <Button variant="secondary" asChild>
                <a href="#docs">
                  <MaterialIcon name="memory" size="sm" />
                  Inspect ZK Circuit Specs
                </a>
              </Button>
              <Button variant="tertiary" size="tertiary" asChild>
                <a href="/api/health">
                  <MaterialIcon name="monitor_heart" size="sm" />
                  Check API Health
                </a>
              </Button>
            </div>
          </div>

          {/* Right Column: Sketchbook Mascot & Live Proof Summary Card */}
          <div className="lg:col-span-5">
            <Card variant="mascot" className="space-y-4">
              <div className="flex items-start justify-between gap-4">
                <div>
                  <Badge variant="uppercase">FIELD PROOF NOTEBOOK</Badge>
                  <CardTitle className="mt-1">
                    Assessor Credential Attestation
                  </CardTitle>
                  <CardDescription>
                    EdDSA-Poseidon signature verified inside browser WebAssembly
                    prover.
                  </CardDescription>
                </div>
                <HedgehogMascot pose="assessor" />
              </div>

              <Separator variant="soft" />

              <div className="grid grid-cols-2 gap-3 type-body-xs">
                <div className="rounded-[4px] bg-surface-soft p-3">
                  <span className="type-utility-xs flex items-center gap-1 text-mute">
                    <MaterialIcon name="euro" size="xs" />
                    ESCROW ASSET
                  </span>
                  <span className="mt-1 block font-bold text-ink">
                    mEURC (6 decimals)
                  </span>
                </div>
                <div className="rounded-[4px] bg-surface-soft p-3">
                  <span className="type-utility-xs flex items-center gap-1 text-mute">
                    <MaterialIcon name="account_tree" size="xs" />
                    MERKLE DEPTH
                  </span>
                  <span className="mt-1 block font-bold text-ink">
                    20 Levels · Poseidon
                  </span>
                </div>
              </div>

              <div className="flex items-center justify-between pt-1 type-body-xs">
                <span className="text-mute">
                  Verified by <InlineCode>AssessorRegistry.sol</InlineCode>
                </span>
                <Badge variant="purple">BabyJubJub EdDSA</Badge>
              </div>
            </Card>
          </div>
        </section>

        {/* Wallet Connection, SIWE Session & mEURC Testnet Faucet Section */}
        <section id="wallet-auth" className="space-y-6">
          <div className="flex flex-col justify-between gap-4 border-b border-hairline pb-3 md:flex-row md:items-end">
            <div>
              <p className="type-heading-sm">
                WALLET CONNECTION, SIWE SESSION & mEURC TESTNET FAUCET
              </p>
              <p className="type-body-sm mt-1 text-body">
                Connect an Ethereum wallet on Foundry Anvil (
                <InlineCode>31337</InlineCode>) or Sepolia (
                <InlineCode>11155111</InlineCode>), verify a role-neutral
                EIP-4361 SIWE <InlineCode>Session</InlineCode>, and mint{" "}
                <strong>1,000.00 mEURC</strong> test tokens for{" "}
                <strong>Client</strong> <strong>Job</strong> escrow.
              </p>
            </div>
            <WalletStatusBar />
          </div>

          <div className="grid grid-cols-1 items-stretch gap-6 lg:grid-cols-2">
            <SiweAuthPanel />
            <MeurcFaucetCard />
          </div>
        </section>

        {/* Interactive Workbench Section (shadcn Tabs, React Hook Form + React Query, Table, Accordion) */}
        <section id="workbench" className="space-y-6">
          <div className="border-b border-hairline pb-3">
            <p className="type-heading-sm">INTERACTIVE PROTOCOL WORKBENCH</p>
            <p className="type-body-sm mt-1 text-body">
              Switch between the <strong>Client</strong> <strong>Job</strong>{" "}
              creation form (powered by <strong>React Hook Form</strong> &{" "}
              <strong>React Query</strong>), the live <strong>Matcher</strong>{" "}
              queue, and <strong>Assessor</strong> Zero-Knowledge{" "}
              <strong>Credential</strong> verification.
            </p>
          </div>

          <Tabs defaultValue="client" className="w-full">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <TabsList>
                <TabsTrigger value="client" variant="product">
                  <MaterialIcon
                    name="edit_document"
                    size="sm"
                    className="mr-1.5"
                  />
                  Client Job Intake (RHF + Query)
                </TabsTrigger>
                <TabsTrigger value="jobs" variant="product">
                  <MaterialIcon name="list_alt" size="sm" className="mr-1.5" />
                  Active Jobs & Matcher Queue
                </TabsTrigger>
                <TabsTrigger value="assessor" variant="product">
                  <MaterialIcon
                    name="verified_user"
                    size="sm"
                    className="mr-1.5"
                  />
                  Assessor Credential & Report
                </TabsTrigger>
              </TabsList>

              <div className="flex items-center gap-1.5">
                <span className="inline-flex items-center gap-1 rounded-full bg-ink px-3.5 py-1.5 text-[13px] font-medium leading-none text-on-dark">
                  <MaterialIcon name="layers" size="xs" />
                  All Assets
                </span>
                <span className="inline-flex items-center gap-1 rounded-full bg-transparent px-3.5 py-1.5 text-[13px] font-medium leading-none text-body">
                  <MaterialIcon name="directions_car" size="xs" />
                  Vehicles
                </span>
                <span className="inline-flex items-center gap-1 rounded-full bg-transparent px-3.5 py-1.5 text-[13px] font-medium leading-none text-body">
                  <MaterialIcon name="sailing" size="xs" />
                  Vessels
                </span>
              </div>
            </div>

            {/* Tab 1: Client Job Intake Form (React Hook Form + React Query) */}
            <TabsContent value="client">
              <ClientJobIntakeForm />
            </TabsContent>

            {/* Tab 2: Active Jobs & Matcher Queue */}
            <TabsContent value="jobs" className="space-y-4">
              <Card variant="product" className="space-y-4">
                <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
                  <div>
                    <CardTitle>On-Chain Job Directory</CardTitle>
                    <CardDescription>
                      Synchronized on demand via <InlineCode>viem</InlineCode>{" "}
                      transaction receipt verification and PostgreSQL + Prisma.
                    </CardDescription>
                  </div>
                  <div className="w-full sm:w-72">
                    <SearchInput
                      placeholder="Filter Jobs by ID or location..."
                      aria-label="Filter Jobs by ID or location"
                    />
                  </div>
                </div>

                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Job ID</TableHead>
                      <TableHead>Damaged Asset</TableHead>
                      <TableHead>Incident Location</TableHead>
                      <TableHead>Escrowed mEURC</TableHead>
                      <TableHead>Status</TableHead>
                      <TableHead>Assessor / Report</TableHead>
                      <TableHead className="text-right">Actions</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {SAMPLE_JOBS.map((job) => (
                      <TableRow key={job.onChainJobId}>
                        <TableCell className="font-mono font-semibold text-ink">
                          {job.onChainJobId}
                        </TableCell>
                        <TableCell className="text-ink">
                          <span className="inline-flex items-center gap-1.5">
                            <MaterialIcon
                              name={job.icon}
                              size="sm"
                              className="text-mute"
                            />
                            {job.assetType}
                          </span>
                        </TableCell>
                        <TableCell>
                          <span className="inline-flex items-center gap-1.5">
                            <MaterialIcon
                              name="location_on"
                              size="sm"
                              className="text-mute"
                            />
                            {job.location}
                          </span>
                        </TableCell>
                        <TableCell className="font-mono text-ink">
                          {job.escrowAmount}
                        </TableCell>
                        <TableCell>
                          <Badge
                            variant={
                              job.status === "COMPLETED"
                                ? "success"
                                : job.status === "MATCHED"
                                  ? "promo"
                                  : "secondary"
                            }
                          >
                            {job.status}
                          </Badge>
                        </TableCell>
                        <TableCell className="font-mono text-[13px]">
                          {job.assessorCommitment}
                        </TableCell>
                        <TableCell className="text-right">
                          <DropdownMenu>
                            <DropdownMenuTrigger asChild>
                              <Button
                                variant="tertiary"
                                size="sm"
                                aria-label={`Actions for ${job.onChainJobId}`}
                              >
                                <MaterialIcon name="more_horiz" size="md" />
                              </Button>
                            </DropdownMenuTrigger>
                            <DropdownMenuContent align="end">
                              <DropdownMenuLabel>
                                Job Lifecycle
                              </DropdownMenuLabel>
                              <DropdownMenuItem>
                                <MaterialIcon name="receipt_long" size="sm" />
                                Verify Receipt via viem
                              </DropdownMenuItem>
                              <DropdownMenuItem>
                                <MaterialIcon name="person_search" size="sm" />
                                Trigger Matcher Assignment
                              </DropdownMenuItem>
                              <DropdownMenuSeparator />
                              <DropdownMenuItem>
                                <MaterialIcon name="fact_check" size="sm" />
                                Inspect Assessment Report Hash
                              </DropdownMenuItem>
                            </DropdownMenuContent>
                          </DropdownMenu>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </Card>
            </TabsContent>

            {/* Tab 3: Assessor Credential & Assessment Report */}
            <TabsContent value="assessor">
              <Card variant="product" className="space-y-4">
                <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
                  <div>
                    <Badge variant="uppercase">ASSESSOR ZERO-KNOWLEDGE</Badge>
                    <CardTitle className="mt-1">
                      Private Qualification & Assessment Report Submission
                    </CardTitle>
                    <CardDescription>
                      Generate a Groth16 proof from your{" "}
                      <strong>Issuer</strong>-signed{" "}
                      <strong>Credential</strong> and submit an immutable{" "}
                      <strong>Assessment Report</strong> hash to release{" "}
                      <InlineCode>mEURC</InlineCode>.
                    </CardDescription>
                  </div>
                  <HedgehogMascot pose="terminal" />
                </div>

                <Accordion type="single" collapsible defaultValue="item-1">
                  <AccordionItem value="item-1">
                    <AccordionTrigger>
                      1. How does the Assessor prove qualification without
                      doxxing their license ID?
                    </AccordionTrigger>
                    <AccordionContent>
                      The <strong>Issuer</strong> signs the{" "}
                      <strong>Assessor</strong>&apos;s license attributes using
                      BabyJubJub EdDSA-Poseidon. In the browser,{" "}
                      <InlineCode>snarkjs</InlineCode> proves that the{" "}
                      <strong>Credential</strong> signature is valid and that
                      the commitment belongs to the on-chain{" "}
                      <strong>Registry</strong> Merkle tree without revealing
                      the underlying identity.
                    </AccordionContent>
                  </AccordionItem>
                  <AccordionItem value="item-2">
                    <AccordionTrigger>
                      2. How does the Matcher assign an eligible Assessor to an
                      open Job?
                    </AccordionTrigger>
                    <AccordionContent>
                      When a <strong>Client</strong> notifies the Next.js Server
                      Action of a confirmed <InlineCode>Job</InlineCode>{" "}
                      creation transaction, the server verifies the receipt via{" "}
                      <InlineCode>viem</InlineCode>, selects an active{" "}
                      <strong>Assessor</strong> based on proximity and{" "}
                      <strong>Credential</strong> status, and submits the{" "}
                      <strong>Matcher</strong> assignment transaction on-chain.
                    </AccordionContent>
                  </AccordionItem>
                  <AccordionItem value="item-3">
                    <AccordionTrigger>
                      3. What happens if a Client or Assessor disputes an
                      Assessment Report?
                    </AccordionTrigger>
                    <AccordionContent>
                      Escrowed <InlineCode>mEURC</InlineCode> remains locked in
                      the smart contract until the <strong>Super Admin</strong>{" "}
                      reviews the signed <strong>Assessment Report</strong>{" "}
                      package and executes on-chain dispute arbitration.
                    </AccordionContent>
                  </AccordionItem>
                </Accordion>
              </Card>
            </TabsContent>
          </Tabs>
        </section>

        {/* 4-Up Protocol Actors & Authorities Grid (DESIGN.md marketing card grid) */}
        <section id="actors" className="space-y-6">
          <div className="border-b border-hairline pb-3">
            <p className="type-heading-sm">CANONICAL PROTOCOL ACTORS</p>
            <p className="type-body-sm mt-1 text-body">
              Four cryptographic boundaries keep asset ownership, expert
              licensing, geographical matching, and escrow settlement decoupled.
            </p>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Card variant="product" className="flex flex-col justify-between">
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <Badge variant="uppercase">ACTOR · 01</Badge>
                  <MaterialIcon
                    name="directions_car"
                    size="md"
                    className="text-ink"
                  />
                </div>
                <CardTitle>Client</CardTitle>
                <CardDescription>
                  Vehicle or vessel owner who proves asset registration via a{" "}
                  <strong>Registry</strong> <strong>Credential</strong> and locks{" "}
                  <InlineCode>mEURC</InlineCode> in escrow to open a{" "}
                  <strong>Job</strong>.
                </CardDescription>
              </div>
              <div className="pt-4">
                <Badge variant="promo">Escrow Depositor</Badge>
              </div>
            </Card>

            <Card variant="product" className="flex flex-col justify-between">
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <Badge variant="uppercase">ACTOR · 02</Badge>
                  <MaterialIcon
                    name="fact_check"
                    size="md"
                    className="text-ink"
                  />
                </div>
                <CardTitle>Assessor</CardTitle>
                <CardDescription>
                  Certified damage inspection expert who proves qualification
                  with a Zero-Knowledge <strong>Credential</strong> and submits
                  the <strong>Assessment Report</strong>.
                </CardDescription>
              </div>
              <div className="pt-4">
                <Badge variant="success">ZK Prover</Badge>
              </div>
            </Card>

            <Card variant="product" className="flex flex-col justify-between">
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <Badge variant="uppercase">AUTHORITY · 03</Badge>
                  <MaterialIcon
                    name="workspace_premium"
                    size="md"
                    className="text-ink"
                  />
                </div>
                <CardTitle>Issuer & Registry</CardTitle>
                <CardDescription>
                  Authorities that sign BabyJubJub EdDSA{" "}
                  <strong>Credentials</strong> for <strong>Assessors</strong>{" "}
                  and attest to vehicle/vessel ownership and active Merkle roots.
                </CardDescription>
              </div>
              <div className="pt-4">
                <Badge variant="purple">EdDSA-Poseidon</Badge>
              </div>
            </Card>

            <Card variant="product" className="flex flex-col justify-between">
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <Badge variant="uppercase">COORDINATOR · 04</Badge>
                  <MaterialIcon name="gavel" size="md" className="text-ink" />
                </div>
                <CardTitle>Matcher & Super Admin</CardTitle>
                <CardDescription>
                  Automated coordinator assigning eligible{" "}
                  <strong>Assessors</strong> to open <strong>Jobs</strong>, with{" "}
                  <strong>Super Admin</strong> governance for dispute
                  arbitration.
                </CardDescription>
              </div>
              <div className="pt-4">
                <Badge variant="secondary">On-Demand Sync</Badge>
              </div>
            </Card>
          </div>
        </section>

        {/* Documentation Two-Mode Layout: 240px Doc Sidebar + Doc Card with Callout Banners & Dark Code Block */}
        <section id="docs" className="space-y-6">
          <div className="border-b border-hairline pb-3">
            <p className="type-heading-sm">
              ZERO-KNOWLEDGE & ESCROW DOCUMENTATION
            </p>
            <p className="type-body-sm mt-1 text-body">
              Request-driven <InlineCode>viem</InlineCode> receipt verification
              and Groth16 proof generation inside the unified Next.js repository.
            </p>
          </div>

          <div className="flex flex-col items-start gap-6 lg:flex-row">
            {/* 240px Doc Sidebar */}
            <aside className="w-full shrink-0 space-y-4 lg:sticky lg:top-[72px] lg:w-[240px]">
              <SearchInput
                placeholder="Ask VELES Docs..."
                aria-label="Search documentation"
              />

              <nav aria-label="Documentation sections" className="space-y-1">
                <div className="pb-1 pt-2 type-utility-xs text-mute">
                  ARCHITECTURE
                </div>
                <a
                  href="#docs"
                  className="flex items-center gap-2.5 rounded-[6px] border border-hairline bg-surface-card px-3 py-2 type-body-xs font-semibold text-ink"
                >
                  <MaterialIcon
                    name="architecture"
                    size="sm"
                    className="text-ink"
                  />
                  <span>Unified Next.js Repo</span>
                </a>
                <a
                  href="#docs"
                  className="flex items-center gap-2.5 rounded-[6px] px-3 py-2 type-body-xs text-body hover:bg-surface-soft"
                >
                  <MaterialIcon name="memory" size="sm" className="text-mute" />
                  <span>Circom Groth16 Circuits</span>
                </a>
                <a
                  href="#docs"
                  className="flex items-center gap-2.5 rounded-[6px] px-3 py-2 type-body-xs text-body hover:bg-surface-soft"
                >
                  <MaterialIcon
                    name="terminal"
                    size="sm"
                    className="text-mute"
                  />
                  <span>On-Demand viem Sync</span>
                </a>
                <a
                  href="#docs"
                  className="flex items-center gap-2.5 rounded-[6px] px-3 py-2 type-body-xs text-body hover:bg-surface-soft"
                >
                  <MaterialIcon
                    name="balance"
                    size="sm"
                    className="text-mute"
                  />
                  <span>Super Admin Arbitration</span>
                </a>
              </nav>
            </aside>

            {/* Doc Card (#fcfcfa warm-white surface) */}
            <Card variant="doc" className="w-full flex-1 space-y-5">
              <div className="space-y-2">
                <Badge variant="uppercase">ADR-0001 · ARCHITECTURE SPEC</Badge>
                <h2 className="type-heading-lg">
                  Request-Driven Receipt Verification & Browser ZK Proving
                </h2>
                <p className="type-body-sm text-body">
                  Instead of running a background block-polling daemon,{" "}
                  <strong>{VELES_PROJECT_NAME}</strong> verifies transaction
                  receipts directly against the RPC node via{" "}
                  <InlineCode>viem</InlineCode> when notified by the{" "}
                  <strong>Client</strong> or <strong>Assessor</strong>, updates
                  PostgreSQL via Prisma, and executes <strong>Matcher</strong>{" "}
                  assignments within the request lifecycle.
                </p>
              </div>

              {/* Four-Color Callout Family from DESIGN.md */}
              <div className="space-y-3">
                <Alert variant="blue">
                  <AlertTitle>Tip — Browser Proving Artifacts:</AlertTitle>
                  <AlertDescription>
                    Compiled Circom <InlineCode>.wasm</InlineCode> and{" "}
                    <InlineCode>.zkey</InlineCode> files live in{" "}
                    <InlineCode>public/circuits/</InlineCode> so{" "}
                    <strong>Clients</strong> and <strong>Assessors</strong>{" "}
                    generate Groth16 proofs locally without exposing private{" "}
                    <strong>Credential</strong> inputs.
                  </AlertDescription>
                </Alert>

                <Alert variant="green">
                  <AlertTitle>Success — Escrowed mEURC Settlement:</AlertTitle>
                  <AlertDescription>
                    Submitting a verified <strong>Assessment Report</strong>{" "}
                    releases the 6-decimal <InlineCode>mEURC</InlineCode> escrow
                    to the assigned <strong>Assessor</strong> in a single atomic
                    transaction.
                  </AlertDescription>
                </Alert>

                <Alert variant="red">
                  <AlertTitle>Warning — Private Key Isolation:</AlertTitle>
                  <AlertDescription>
                    Never expose <InlineCode>MATCHER_PRIVATE_KEY</InlineCode>,{" "}
                    <InlineCode>ISSUER_EDDSA_PRIVATE_KEY</InlineCode>, or{" "}
                    <InlineCode>REGISTRY_EDDSA_PRIVATE_KEY</InlineCode> outside{" "}
                    <InlineCode>src/server/</InlineCode>.
                  </AlertDescription>
                </Alert>

                <Alert variant="purple">
                  <AlertTitle>Reference — Domain Vocabulary:</AlertTitle>
                  <AlertDescription>
                    All database models, Solidity contracts, and UI components
                    follow <InlineCode>GLOSSARY.md</InlineCode> canonical terms.
                  </AlertDescription>
                </Alert>
              </div>

              {/* Dark Olive-Charcoal Code Block (#23251d) */}
              <CodeBlock label="src/server/actions/syncJobReceipt.ts">
                {`// Verify Client Job creation receipt via viem & trigger Matcher assignment
const receipt = await publicClient.waitForTransactionReceipt({ hash: txHash });
const job = await prisma.job.update({
  where: { txHash },
  data: { status: "MATCHED", assessorAddress: eligibleAssessor.walletAddress },
});
return { onChainJobId: job.onChainJobId, status: job.status };`}
              </CodeBlock>
            </Card>
          </div>
        </section>

        {/* 3-Up Pricing / Escrow Tiers Card Grid (pricing-tier-card 32px padding) */}
        <section id="escrow" className="space-y-6">
          <div className="border-b border-hairline pb-3">
            <p className="type-heading-sm">STANDARD mEURC ESCROW TIERS</p>
            <p className="type-body-sm mt-1 text-body">
              Transparent escrow deposits locked by the <strong>Client</strong>{" "}
              and released upon <strong>Assessment Report</strong> completion.
            </p>
          </div>

          <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
            <Card
              variant="pricing"
              className="flex flex-col justify-between space-y-6"
            >
              <div className="space-y-3">
                <Badge variant="uppercase">ROAD REGISTRY</Badge>
                <h3 className="type-display-lg">Passenger Vehicle</h3>
                <p className="type-display-xl">450 mEURC</p>
                <p className="type-body-sm text-body">
                  Standard collision and structural inspection for personal
                  automobiles attested by the <strong>Registry</strong>.
                </p>
              </div>
              <Button variant="secondary" className="w-full">
                <MaterialIcon name="directions_car" size="sm" />
                Select Vehicle Tier
              </Button>
            </Card>

            <Card
              variant="pricing"
              className="flex flex-col justify-between space-y-6"
            >
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <Badge variant="uppercase">MARITIME REGISTRY</Badge>
                  <Badge variant="promo">Most Requested</Badge>
                </div>
                <h3 className="type-display-lg">Motor & Sailing Vessel</h3>
                <p className="type-display-xl">1,200 mEURC</p>
                <p className="type-body-sm text-body">
                  Certified hull, propulsion, and marina incident inspection by
                  a maritime-qualified <strong>Assessor</strong>.
                </p>
              </div>
              <Button variant="primary" className="w-full">
                <MaterialIcon name="sailing" size="sm" filled />
                Post Maritime Job
              </Button>
            </Card>

            <Card
              variant="pricing"
              className="flex flex-col justify-between space-y-6"
            >
              <div className="space-y-3">
                <Badge variant="uppercase">COMMERCIAL & ARBITRATION</Badge>
                <h3 className="type-display-lg">Heavy Fleet & Dispute</h3>
                <p className="type-display-xl">780 mEURC</p>
                <p className="type-body-sm text-body">
                  Multi-axle commercial transport inspection with priority{" "}
                  <strong>Matcher</strong> routing and{" "}
                  <strong>Super Admin</strong> review support.
                </p>
              </div>
              <Button variant="secondary" className="w-full">
                <MaterialIcon name="local_shipping" size="sm" />
                Select Fleet Tier
              </Button>
            </Card>
          </div>
        </section>
      </main>

      {/* Footer Section (6-column link grid on cream canvas with 1px hairline top rule) */}
      <footer className="border-t border-hairline bg-canvas px-6 py-8">
        <div className="mx-auto max-w-[1280px] space-y-8">
          <div className="grid grid-cols-2 gap-6 sm:grid-cols-3 lg:grid-cols-6 type-body-xs">
            <div className="space-y-2">
              <p className="type-utility-xs text-ink">PROTOCOL</p>
              <ul className="space-y-1.5 text-body">
                <li>Client Job Escrow</li>
                <li>Matcher Coordinator</li>
                <li>Assessor Directory</li>
              </ul>
            </div>
            <div className="space-y-2">
              <p className="type-utility-xs text-ink">ZERO-KNOWLEDGE</p>
              <ul className="space-y-1.5 text-body">
                <li>Circom Groth16</li>
                <li>Poseidon Merkle Tree</li>
                <li>BabyJubJub EdDSA</li>
              </ul>
            </div>
            <div className="space-y-2">
              <p className="type-utility-xs text-ink">AUTHORITIES</p>
              <ul className="space-y-1.5 text-body">
                <li>Issuer Attestations</li>
                <li>Vehicle & Vessel Registry</li>
                <li>Super Admin Governance</li>
              </ul>
            </div>
            <div className="space-y-2">
              <p className="type-utility-xs text-ink">CONTRACTS</p>
              <ul className="space-y-1.5 text-body">
                <li>mEURC Stablecoin</li>
                <li>JobEscrow.sol</li>
                <li>AssessorRegistry.sol</li>
              </ul>
            </div>
            <div className="space-y-2">
              <p className="type-utility-xs text-ink">DEVELOPERS</p>
              <ul className="space-y-1.5 text-body">
                <li>ADR-0001 Architecture</li>
                <li>GLOSSARY.md</li>
                <li>Foundry & Vitest Suite</li>
              </ul>
            </div>
            <div className="space-y-2">
              <p className="type-utility-xs text-ink">STATUS</p>
              <ul className="space-y-1.5 text-body">
                <li>
                  <a href="/api/health" className="text-link-teal">
                    /api/health Probe
                  </a>
                </li>
                <li>Ethereum Sepolia</li>
                <li>Prisma PostgreSQL</li>
              </ul>
            </div>
          </div>

          <Separator variant="hairline" />

          <div className="flex flex-col items-start justify-between gap-4 sm:flex-row sm:items-center">
            <div className="flex items-center gap-2.5">
              <HedgehogMascot pose="logo" />
              <span className="font-bold text-ink">
                {VELES_PROJECT_NAME} — ProcjenaLink
              </span>
              <span className="type-caption-xs text-mute">
                · Web3 & ZK Damage Assessment
              </span>
            </div>

            <div className="flex items-center gap-3">
              <Avatar>
                <AvatarFallback>VL</AvatarFallback>
              </Avatar>
              <span className="type-caption-xs text-mute">
                DESIGN SYSTEM: POSTHOG SKETCHBOOK CREAM (#EEEFE9)
              </span>
            </div>
          </div>
        </div>
      </footer>
    </div>
  );
}
