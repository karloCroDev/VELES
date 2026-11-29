# VELES — Runbook za 5-minutni demo pred žirijem

Ovaj vodič pokriva pripremu okruženja, uloge i korak-po-korak tijek 5-minutne prezentacije platforme **VELES** (glavni tok u Zagrebu + bonus širenje Vala 2 na 50 km za plovilo u Splitu).

---

## 1. Priprema prije nastupa

1. **Generiranje / provjera BabyJubJub EdDSA ključeva** (Issuer & Registry):
   ```bash
   pnpm keys:eddsa
   # ili za postojeće privatne ključeve u .env:
   pnpm keys:eddsa --from-env
   ```
   Unesite ispisane `ISSUER_EDDSA_PRIVATE_KEY`, `REGISTRY_EDDSA_PRIVATE_KEY` i odgovarajuće `*_PUBLIC_KEY_AX/AY` vrijednosti u `.env`.

2. **Deploy svih 5 pametnih ugovora** (`MockEURC`, `OwnershipCredentialVerifier`, `AssessorCredentialVerifier`, `AssessorRegistry`, `JobMarket`):
   - **Lokalni Anvil:**
     ```bash
     anvil --chain-id 31337
     pnpm deploy:anvil
     ```
   - **Sepolia testnet (s Etherscan verifikacijom):**
     ```bash
     pnpm deploy:sepolia
     ```
   Kopirajte ispisane adrese ugovora u `.env` (`MOCK_EURC_ADDRESS`, `ASSESSOR_REGISTRY_ADDRESS`, `JOB_MARKET_ADDRESS` i `NEXT_PUBLIC_*` varijable).

3. **Idempotentni seed demo podataka** (6 Procjenitelja u ZG/ST/RI + 2 Klijenta + ZK registracija + `mEURC` + JSON backupi vjerodajnica):
   ```bash
   pnpm demo:seed
   ```
   > **Napomena:** Skripta je idempotentna — sigurno ju je pokrenuti više puta. JSON backupi vjerodajnica spremaju se u `.demo-credentials/` (ignorirano u Gitu). Za seed bez on-chain transakcija koristite `pnpm demo:seed --db-only`.

4. **Automatizirani E2E smoke test prije prezentacije** (lokalni Anvil + PostgreSQL + pravi Groth16 dokazi):
   ```bash
   pnpm test:demo
   ```

5. **Pokretanje aplikacije:**
   ```bash
   pnpm dev
   ```

---

## 2. Demo parametri na lancu (`JobMarket`)

| Parametar | Demo vrijednost | Namjena |
| --- | --- | --- |
| `waveWindow` | `60 s` (1 min) | Čekanje prije širenja Matcher vala (20 km → 50 km → svi) |
| `acceptWindow` | `300 s` (5 min) | Rok za prihvaćanje otvorenog Posla |
| `reportWindow` | `180 s` (3 min) | Rok za predaju Izvještaja o procjeni |
| `autoReleaseWindow` | `120 s` (2 min) | Rok za potvrdu ili otvaranje spora prije automatske isplate |
| `feeBps` | `1000` (10 %) | Naknada platforme (90 % Procjenitelj / 10 % Treasury) |
| Cijena `Osobni automobil` (bit `0`) | `100 mEURC` | Glavni Zagreb scenarij |
| Cijena `Jahta` (bit `8`) | `300 mEURC` | Bonus Split scenarij (Plovila) |

---

## 3. Demo uloge i računi (Anvil #0 – #9)

### Infrastruktura

| Uloga | Anvil račun | Adresa |
| --- | --- | --- |
| **Super Admin / Deployer** | `#0` | `0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266` |
| **Matcher** | `#1` | `0x70997970C51812dc3A010C7d01b50e0d17dc79C8` |

### 2 demo Klijenta (s potpisanim `OwnershipCredential` zapisima Registra)

| Klijent | Anvil | Adresa | Imovina (bit) | Lokacija štete |
| --- | --- | --- | --- | --- |
| **Klijent 1** (`zagreb-car`) | `#2` | `0x3C44CdDdB6a900fa2b585dd299e03d12FA4293BC` | `Osobni automobil` (bit `0`, `M1 · 110 kW`) | Ilica 242, Zagreb |
| **Klijent 2** (`split-vessel`) | `#3` | `0x90F79bf6EB2c4f870365E785982E1f101E93b906` | `Jahta` (bit `8`, `16,4 m`) | Obala kneza Branimira 16, Split |

### 6 demo Procjenitelja (ZG / ST / RI)

| ID | Grad | Ime | Anvil | Bazna lokacija | Kategorije (bitovi) | Uloga u demu |
| --- | --- | --- | --- | --- | --- | --- |
| `zg-1` | **ZG** | Ivan Horvat | `#4` | Savska cesta 66, Zagreb (~2 km od ZG centra) | `0, 1, 2` (mask `7`) | **Val 1 utrka u Zagrebu** — pobjeđuje i predaje Izvještaj |
| `zg-2` | **ZG** | Maja Kovač | `#5` | Zagrebačka 12, Velika Gorica (~15 km od ZG centra) | `0, 3, 4` (mask `25`) | **Val 1 utrka u Zagrebu** — pokušaj prihvaćanja dobiva revert |
| `st-1` | **ST** | Marko Babić | `#6` | Poljička cesta 35, Split (~2 km od ST marine) | `0, 1, 2` (mask `7`) | Samo vozila (bez plovila) → **Val 1 za jahtu u Splitu je prazan** |
| `st-2` | **ST** | Petra Radić | `#7` | Obala kneza Domagoja 1, Rogoznica (~37 km od ST) | `7, 8, 9, 10` (mask `1920`) | **Val 2 (50 km) za jahtu u Splitu** — prihvaća posao |
| `ri-1` | **RI** | Luka Novak | `#8` | Riva 14, Rijeka | `0, 2, 7, 8` (mask `389`) | Val 3 / nacionalna pokrivenost (vozila + plovila) |
| `ri-2` | **RI** | Ana Jurić | `#9` | Vukovarska 42, Rijeka | `1, 5, 6, 11, 12` (mask `6242`) | Val 3 / nacionalna pokrivenost (specijalna + gospodarska) |

---

## 4. Scenarij prezentacije uživo (0:00 – 5:00)

Pripremite **3 prozora/profila preglednika** (ili MetaMask račune): **Super Admin**, **Klijent 1**, **Procjenitelj ZG-1** (+ po želji **Procjenitelj ZG-2** za utrku prihvaćanja).

### 0:00 – 0:45 · Uvod i Super Admin konfiguracija
1. Otvorite `/admin/settings` kao **Super Admin** (`#0`).
2. Pokažite žive on-chain parametre: `Demo` preset (`1 min / 5 min / 3 min / 2 min`), naknadu `10 %`, cjenik za 14 kategorija i EdDSA javne ključeve Izdavatelja i Registra.
3. Ukratko otvorite `/admin/assessors` — svih 6 Procjenitelja (ZG, ST, RI) registrirano je s ZK dokazom, bez objave broja licence na lancu.

### 0:45 – 1:45 · Klijent 1 objavljuje Posao u Zagrebu (`Osobni automobil`)
1. Prebacite se na **Klijenta 1** (`#2`) i otvorite `/client/jobs/new`.
2. Kliknite **Faucet** (`mEURC`) ako treba napuniti balans (`1.000 mEURC`).
3. Odaberite pohranjenu vjerodajnicu vlasništva (`Osobni automobil`, `M1 · 110 kW`), unesite lokaciju `Ilica 242, Zagreb`, javni sažetak i detaljni opis štete + fotografiju.
4. Kliknite **Objavi posao**:
   - Preglednik šifrira opis i fotografije s **AES-256-GCM** i šalje samo šifrat na IPFS.
   - Preglednik generira **Groth16 ZK dokaz vlasništva** (VIN/registracija nikada ne idu na lanac).
   - MetaMask odobrava `100 mEURC` i poziva `postJob` → `100 mEURC` se zaključava u escrow.
   - **Matcher** automatski objavljuje **Val 1 (`<= 20 km`)** s Merkle korijenom za zagrebačke Procjenitelje (`Ivan Horvat` i `Maja Kovač`).

### 1:45 – 2:45 · Val 1 utrka prihvaćanja
1. Otvorite `/assessor/offers` kao **Ivan Horvat (`zg-1`, `#4`)** i **Maja Kovač (`zg-2`, `#5`)** — oboje vide ponudu s neto zaradom `90 mEURC` i Merkle dokazom.
2. **Ivan Horvat** klikne **Prihvati posao** → `acceptJob` prolazi, status prelazi u `Assigned`.
3. **Maja Kovač** klikne **Prihvati posao** na isti Posao → pametni ugovor atomski odbija transakciju (`JobNotOpen`). Naglasite žiriju: nema dvostruke dodjele niti centraliziranog locka.

### 2:45 – 3:45 · Privatni uvid i šifrirani Izvještaj o procjeni
1. Na stranici `/assessor/jobs/<id>` **Ivan Horvat** dobiva točnu lokaciju vozila (`Ilica 242, Zagreb`) i AES ključ za dešifriranje opisa/fotografija (Maja Kovač nema pristup).
2. Otvorite `/assessor/jobs/<id>/report`, priložite PDF **Izvještaja o procjeni** i kliknite **Predaj izvještaj**:
   - PDF se šifrira s AES-256-GCM, sprema na IPFS, a `keccak256` hash šifrata bilježi se na lancu (`submitReport`, status `ReportSubmitted`).

### 3:45 – 4:30 · Verifikacija, potvrda i 90 / 10 isplata
1. Vratite se na **Klijenta 1** (`/client/jobs/<id>`): aplikacija dohvaća ključ izvještaja, provjerava `keccak256` hash prema lancu i dešifrira PDF u pregledniku.
2. Klijent 1 klikne **Potvrdi izvještaj** (`confirmJob`) → status prelazi u `Completed`.
3. Pokažite rezultat:
   - **Ivan Horvat (`zg-1`)** primio je točno **+90 mEURC** (`90 %`).
   - **Treasury** je primio točno **+10 mEURC** (`10 %`).
   - Reputacija u `AssessorRegistry` porasla je na `completedJobs = 1`.

### 4:30 – 5:00 · Bonus tok: Širenje Vala 2 (`50 km`) za plovilo u Splitu
1. Kao **Klijent 2 (`#3`)** objavite Posao za **Jahtu** (`300 mEURC`) na lokaciji `Obala kneza Branimira 16, Split`.
2. **Val 1 (`<= 20 km`)** ima `0` pozvanih Procjenitelja jer jedini splitski Procjenitelj (`Marko Babić`) ima certifikat samo za vozila.
3. Nakon isteka `waveWindow` (`1 min`), osvježite ponude kod **Petre Radić (`st-2`, `#7`, Rogoznica ~37 km)**:
   - Matcher automatski objavljuje **Val 2 (`<= 50 km`)** i izdaje Merkle dokaz Petri Radić.
   - Petra Radić prihvaća posao (`Assigned`).

---

## 5. Brzi oporavak (Plan B)

- Ako se stanje na lokalnom Anvilu pokvari prije nastupa, resetirajte Anvil, pokrenite `pnpm deploy:anvil && pnpm demo:seed` — sve je ponovno spremno za manje od 30 sekundi.
- Ako preglednik izgubi `localStorage` vjerodajnice, uvezite odgovarajuću JSON datoteku iz `.demo-credentials/` (`assessor-*.json` ili `client-*.json`).
- Za brzu provjeru bez ručnog klikanja pokrenite `pnpm test:demo`.
