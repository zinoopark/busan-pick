//! LiteSVM tests for `busan_pick`. Run `anchor build` first: the tests load
//! `target/deploy/busan_pick.so` (SBPF v3) into LiteSVM.
#![allow(clippy::result_large_err)] // LiteSVM's FailedTransactionMetadata

use {
    anchor_lang::{
        prelude::Pubkey,
        solana_program::{
            instruction::Instruction, program_pack::Pack, system_instruction, system_program,
        },
        AccountDeserialize, InstructionData, ToAccountMetas,
    },
    anchor_spl::token::spl_token::{
        self,
        instruction::AuthorityType,
        state::{Account as SplAccount, Mint as SplMint},
    },
    busan_pick::{
        accounts as acc, instruction as ixn, Config, CreateItoParams, Dividend, Ito, Phase, Pool,
        Receipt, Subscription, CONFIG_SEED, DIVIDEND_SEED, DIVIDEND_VAULT_SEED, ELIGIBILITY_SEED,
        ESCROW_SEED, ITO_SEED, POOL_KRW_SEED, POOL_SEED, POOL_SHARE_SEED, RECEIPT_SEED,
        SUBSCRIPTION_SEED,
    },
    litesvm::{types::TransactionResult, LiteSVM},
    solana_keypair::Keypair,
    solana_message::{Message, VersionedMessage},
    solana_signer::Signer,
    solana_transaction::versioned::VersionedTransaction,
};

const PRICE: u64 = 10_000;
const LAMPORTS_PER_SOL: u64 = 1_000_000_000;
const PROGRAM_SO: &str = concat!(
    env!("CARGO_MANIFEST_DIR"),
    "/../../target/deploy/busan_pick.so"
);

// Custom error codes (BusanPickError, in declaration order from 6000).
const UNAUTHORIZED: u32 = 6000;
const INVALID_OWNER: u32 = 6004;
const ZERO_AMOUNT: u32 = 6005;
const INVALID_PHASE: u32 = 6007;
const SUBSCRIPTION_CLOSED: u32 = 6008;
const NOT_ELIGIBLE: u32 = 6009;
const ALREADY_SETTLED: u32 = 6011;
const NOT_ALL_SETTLED: u32 = 6012;
const INSUFFICIENT_LIQUIDITY: u32 = 6015;
const SLIPPAGE_EXCEEDED: u32 = 6016;
const INVALID_POOL: u32 = 6019;
const INVALID_RECIPIENT: u32 = 6020;
const NOTHING_TO_PAY: u32 = 6021;

fn pda(seeds: &[&[u8]]) -> Pubkey {
    Pubkey::find_program_address(seeds, &busan_pick::ID).0
}

fn sub_pda(ito: &Pubkey, owner: &Pubkey, phase: Phase) -> Pubkey {
    pda(&[
        SUBSCRIPTION_SEED,
        ito.as_ref(),
        owner.as_ref(),
        &[phase as u8],
    ])
}

fn elig_pda(ito: &Pubkey, wallet: &Pubkey) -> Pubkey {
    pda(&[ELIGIBILITY_SEED, ito.as_ref(), wallet.as_ref()])
}

fn program_ix(accounts: impl ToAccountMetas, data: impl InstructionData) -> Instruction {
    Instruction {
        program_id: busan_pick::ID,
        accounts: accounts.to_account_metas(None),
        data: data.data(),
    }
}

/// Independent reference for the Uniswap V2 formulas (not using `busan_pick::math`).
fn ref_out(amount_in: u64, r_in: u64, r_out: u64) -> u64 {
    let x = amount_in as u128 * 997;
    (x * r_out as u128 / (r_in as u128 * 1000 + x)) as u64
}

fn ref_in(amount_out: u64, r_in: u64, r_out: u64) -> u64 {
    (r_in as u128 * amount_out as u128 * 1000 / ((r_out - amount_out) as u128 * 997) + 1) as u64
}

fn assert_custom(err: &str, code: u32) {
    assert!(
        err.contains(&format!("Custom({code})")),
        "expected custom error {code}, got: {err}"
    );
}

/// `init` of a PDA that already exists (one subscription per period, one receipt per holder,
/// one dividend per round) fails in the system program.
fn assert_already_in_use(res: TransactionResult) {
    match res {
        Ok(meta) => panic!("expected failure, got success:\n{}", meta.logs.join("\n")),
        Err(e) => {
            let logs = e.meta.logs.join("\n");
            assert!(logs.contains("already in use"), "{:?}\n{logs}", e.err);
        }
    }
}

struct ItoAccts {
    ito: Pubkey,
    share_mint: Pubkey,
    escrow: Pubkey,
}

struct PoolAccts {
    share_mint: Pubkey,
    pool: Pubkey,
    share_vault: Pubkey,
    krw_vault: Pubkey,
}

struct Env {
    svm: LiteSVM,
    /// Server / ops wallet: program admin, fee payer of every transaction, KRW mint authority.
    admin: Keypair,
    krw_mint: Pubkey,
    config: Pubkey,
}

impl Env {
    fn new() -> Self {
        let mut svm = LiteSVM::new();
        let bytes = std::fs::read(PROGRAM_SO)
            .unwrap_or_else(|e| panic!("{PROGRAM_SO}: {e}. Run `anchor build` first."));
        svm.add_program(busan_pick::ID, &bytes).unwrap();
        let admin = Keypair::new();
        svm.airdrop(&admin.pubkey(), 10_000 * LAMPORTS_PER_SOL)
            .unwrap();
        let mut env = Env {
            svm,
            admin,
            krw_mint: Pubkey::default(),
            config: pda(&[CONFIG_SEED]),
        };
        let admin_pk = env.admin.pubkey();
        env.krw_mint = env.create_mint(&admin_pk, 0);
        let ix = program_ix(
            acc::Initialize {
                admin: admin_pk,
                config: env.config,
                system_program: system_program::ID,
            },
            ixn::Initialize {
                krw_mint: env.krw_mint,
            },
        );
        env.send_ok(vec![ix], &[]);
        env
    }

    fn admin_pk(&self) -> Pubkey {
        self.admin.pubkey()
    }

    /// Sends a transaction paid by the admin (the server). `signers` are the extra signers.
    fn send(&mut self, ixs: Vec<Instruction>, signers: &[&Keypair]) -> TransactionResult {
        self.svm.expire_blockhash();
        let blockhash = self.svm.latest_blockhash();
        let msg = Message::new_with_blockhash(&ixs, Some(&self.admin.pubkey()), &blockhash);
        let mut all: Vec<&Keypair> = vec![&self.admin];
        all.extend_from_slice(signers);
        let tx = VersionedTransaction::try_new(VersionedMessage::Legacy(msg), &all[..]).unwrap();
        // Keep every batch within the real packet limit (LiteSVM does not enforce it).
        let size = 1 + 64 * tx.signatures.len() + tx.message.serialize().len();
        assert!(size <= 1232, "transaction is {size} bytes (> 1232)");
        self.svm.send_transaction(tx)
    }

    fn send_ok(&mut self, ixs: Vec<Instruction>, signers: &[&Keypair]) -> u64 {
        match self.send(ixs, signers) {
            Ok(meta) => meta.compute_units_consumed,
            Err(e) => panic!(
                "transaction failed: {:?}\n{}",
                e.err,
                e.meta.logs.join("\n")
            ),
        }
    }

    fn send_err(&mut self, ixs: Vec<Instruction>, signers: &[&Keypair]) -> String {
        match self.send(ixs, signers) {
            Ok(meta) => panic!("expected failure, got success:\n{}", meta.logs.join("\n")),
            Err(e) => format!("{:?}\n{}", e.err, e.meta.logs.join("\n")),
        }
    }

    // ---------- SPL token helpers ----------

    fn create_mint(&mut self, authority: &Pubkey, decimals: u8) -> Pubkey {
        let mint = Keypair::new();
        let rent = self.svm.minimum_balance_for_rent_exemption(SplMint::LEN);
        let ixs = vec![
            system_instruction::create_account(
                &self.admin.pubkey(),
                &mint.pubkey(),
                rent,
                SplMint::LEN as u64,
                &spl_token::ID,
            ),
            spl_token::instruction::initialize_mint2(
                &spl_token::ID,
                &mint.pubkey(),
                authority,
                None,
                decimals,
            )
            .unwrap(),
        ];
        self.send_ok(ixs, &[&mint]);
        mint.pubkey()
    }

    fn token_account(&mut self, mint: &Pubkey, owner: &Pubkey) -> Pubkey {
        let account = Keypair::new();
        let rent = self.svm.minimum_balance_for_rent_exemption(SplAccount::LEN);
        let ixs = vec![
            system_instruction::create_account(
                &self.admin.pubkey(),
                &account.pubkey(),
                rent,
                SplAccount::LEN as u64,
                &spl_token::ID,
            ),
            spl_token::instruction::initialize_account3(
                &spl_token::ID,
                &account.pubkey(),
                mint,
                owner,
            )
            .unwrap(),
        ];
        self.send_ok(ixs, &[&account]);
        account.pubkey()
    }

    /// Mints with the admin as mint authority (KRW, or a pre-seeded share mint).
    fn mint_to(&mut self, mint: &Pubkey, dest: &Pubkey, amount: u64) {
        let ix = spl_token::instruction::mint_to(
            &spl_token::ID,
            mint,
            dest,
            &self.admin.pubkey(),
            &[],
            amount,
        )
        .unwrap();
        self.send_ok(vec![ix], &[]);
    }

    fn krw_account(&mut self, owner: &Pubkey, amount: u64) -> Pubkey {
        let krw_mint = self.krw_mint;
        let account = self.token_account(&krw_mint, owner);
        if amount > 0 {
            self.mint_to(&krw_mint, &account, amount);
        }
        account
    }

    fn balance(&self, token_account: &Pubkey) -> u64 {
        let account = self.svm.get_account(token_account).unwrap();
        SplAccount::unpack(&account.data).unwrap().amount
    }

    fn supply(&self, mint: &Pubkey) -> u64 {
        let account = self.svm.get_account(mint).unwrap();
        SplMint::unpack(&account.data).unwrap().supply
    }

    fn fetch<T: AccountDeserialize>(&self, address: &Pubkey) -> T {
        let account = self
            .svm
            .get_account(address)
            .unwrap_or_else(|| panic!("account {address} not found"));
        T::try_deserialize(&mut account.data.as_slice()).unwrap()
    }

    fn exists(&self, address: &Pubkey) -> bool {
        self.svm
            .get_account(address)
            .is_some_and(|a| a.lamports > 0)
    }

    // ---------- program helpers ----------

    /// Server flow: create the share mint, then hand its mint authority to the ITO PDA.
    fn create_ito_with(
        &mut self,
        shop: Pubkey,
        lp_provider: Pubkey,
        offer_qty: u64,
        priority_qty: u64,
        liquidity_qty: u64,
    ) -> ItoAccts {
        let admin = self.admin_pk();
        let share_mint = self.create_mint(&admin, 0);
        let ito = pda(&[ITO_SEED, share_mint.as_ref()]);
        let escrow = pda(&[ESCROW_SEED, ito.as_ref()]);
        let set_authority = spl_token::instruction::set_authority(
            &spl_token::ID,
            &share_mint,
            Some(&ito),
            AuthorityType::MintTokens,
            &admin,
            &[],
        )
        .unwrap();
        self.send_ok(vec![set_authority], &[]);

        let ix = program_ix(
            acc::CreateIto {
                admin,
                config: self.config,
                krw_mint: self.krw_mint,
                share_mint,
                ito,
                escrow,
                token_program: spl_token::ID,
                system_program: system_program::ID,
            },
            ixn::CreateIto {
                params: CreateItoParams {
                    shop,
                    lp_provider,
                    price_krw: PRICE,
                    offer_qty,
                    priority_qty,
                    liquidity_qty,
                    min_raise_bps: 8_000,
                },
            },
        );
        self.send_ok(vec![ix], &[]);
        ItoAccts {
            ito,
            share_mint,
            escrow,
        }
    }

    /// The demo ITO numbers: offer 90,000 (priority 18,000) + liquidity 10,000 at 10,000 KRW.
    fn create_demo_ito(&mut self, shop: Pubkey, lp_provider: Pubkey) -> ItoAccts {
        self.create_ito_with(shop, lp_provider, 90_000, 18_000, 10_000)
    }

    fn grant(&mut self, ito: &Pubkey, wallet: &Pubkey) {
        let ix = program_ix(
            acc::GrantPriority {
                admin: self.admin_pk(),
                config: self.config,
                ito: *ito,
                wallet: *wallet,
                eligibility: elig_pda(ito, wallet),
                system_program: system_program::ID,
            },
            ixn::GrantPriority {},
        );
        self.send_ok(vec![ix], &[]);
    }

    fn subscribe_ix(
        &self,
        t: &ItoAccts,
        subscriber: &Pubkey,
        subscriber_krw: &Pubkey,
        qty: u64,
        eligibility: Option<Pubkey>,
    ) -> Instruction {
        let phase = self.fetch::<Ito>(&t.ito).phase;
        program_ix(
            acc::Subscribe {
                fee_payer: self.admin_pk(),
                subscriber: *subscriber,
                ito: t.ito,
                eligibility,
                subscription: sub_pda(&t.ito, subscriber, phase),
                subscriber_krw: *subscriber_krw,
                escrow: t.escrow,
                token_program: spl_token::ID,
                system_program: system_program::ID,
            },
            ixn::Subscribe { qty },
        )
    }

    /// Subscribes, passing the subscriber's own eligibility account when it exists.
    fn subscribe(
        &mut self,
        t: &ItoAccts,
        subscriber: &Keypair,
        subscriber_krw: &Pubkey,
        qty: u64,
    ) -> TransactionResult {
        let elig = elig_pda(&t.ito, &subscriber.pubkey());
        let eligibility = self.exists(&elig).then_some(elig);
        let ix = self.subscribe_ix(t, &subscriber.pubkey(), subscriber_krw, qty, eligibility);
        self.send(vec![ix], &[subscriber])
    }

    fn subscribe_ok(&mut self, t: &ItoAccts, subscriber: &Keypair, krw: &Pubkey, qty: u64) {
        if let Err(e) = self.subscribe(t, subscriber, krw, qty) {
            panic!("subscribe failed: {:?}\n{}", e.err, e.meta.logs.join("\n"));
        }
    }

    fn advance_ix(&self, ito: &Pubkey, admin: &Pubkey) -> Instruction {
        program_ix(
            acc::Advance {
                admin: *admin,
                config: self.config,
                ito: *ito,
            },
            ixn::Advance {},
        )
    }

    fn advance(&mut self, ito: &Pubkey) -> Ito {
        let ix = self.advance_ix(ito, &self.admin_pk());
        self.send_ok(vec![ix], &[]);
        self.fetch(ito)
    }

    fn settle_ix(
        &self,
        t: &ItoAccts,
        owner: &Pubkey,
        phase: Phase,
        krw: &Pubkey,
        share: &Pubkey,
    ) -> Instruction {
        program_ix(
            acc::Settle {
                ito: t.ito,
                subscription: sub_pda(&t.ito, owner, phase),
                subscriber_krw: *krw,
                subscriber_share: *share,
                escrow: t.escrow,
                share_mint: t.share_mint,
                token_program: spl_token::ID,
            },
            ixn::Settle {},
        )
    }

    /// Settles in batches of `per_tx` instructions per transaction (as the server crank does).
    /// Returns the largest compute-unit use of a batch.
    fn settle_batched(&mut self, ixs: Vec<Instruction>, per_tx: usize) -> u64 {
        let mut max_cu = 0;
        for chunk in ixs.chunks(per_tx) {
            max_cu = max_cu.max(self.send_ok(chunk.to_vec(), &[]));
        }
        max_cu
    }

    fn list_ix(
        &self,
        t: &ItoAccts,
        lp_share: &Pubkey,
        lp_krw: &Pubkey,
        shop_krw: &Pubkey,
    ) -> Instruction {
        program_ix(
            acc::List {
                admin: self.admin_pk(),
                config: self.config,
                ito: t.ito,
                share_mint: t.share_mint,
                escrow: t.escrow,
                lp_provider_share: *lp_share,
                lp_provider_krw: *lp_krw,
                shop_krw: *shop_krw,
                token_program: spl_token::ID,
            },
            ixn::List {},
        )
    }

    fn create_pool(
        &mut self,
        share_mint: &Pubkey,
        lp: &Keypair,
        lp_share: &Pubkey,
        lp_krw: &Pubkey,
        share_amount: u64,
        krw_amount: u64,
    ) -> PoolAccts {
        let pool = pda(&[POOL_SEED, share_mint.as_ref()]);
        let share_vault = pda(&[POOL_SHARE_SEED, pool.as_ref()]);
        let krw_vault = pda(&[POOL_KRW_SEED, pool.as_ref()]);
        let ix = program_ix(
            acc::CreatePool {
                fee_payer: self.admin_pk(),
                lp_provider: lp.pubkey(),
                config: self.config,
                krw_mint: self.krw_mint,
                share_mint: *share_mint,
                pool,
                share_vault,
                krw_vault,
                lp_share: *lp_share,
                lp_krw: *lp_krw,
                token_program: spl_token::ID,
                system_program: system_program::ID,
            },
            ixn::CreatePool {
                share_amount,
                krw_amount,
            },
        );
        self.send_ok(vec![ix], &[lp]);
        PoolAccts {
            share_mint: *share_mint,
            pool,
            share_vault,
            krw_vault,
        }
    }

    #[allow(clippy::too_many_arguments)]
    fn swap_ix(
        &self,
        p: &PoolAccts,
        user: &Pubkey,
        user_share: &Pubkey,
        user_krw: &Pubkey,
        krw_to_share: bool,
        exact_out: bool,
        amount: u64,
        limit: u64,
    ) -> Instruction {
        program_ix(
            acc::Swap {
                user: *user,
                share_mint: p.share_mint,
                pool: p.pool,
                share_vault: p.share_vault,
                krw_vault: p.krw_vault,
                user_share: *user_share,
                user_krw: *user_krw,
                token_program: spl_token::ID,
            },
            ixn::Swap {
                krw_to_share,
                exact_out,
                amount,
                limit,
            },
        )
    }

    fn reserves(&self, p: &PoolAccts) -> (u64, u64) {
        (self.balance(&p.share_vault), self.balance(&p.krw_vault))
    }

    fn declare_dividend_ix(
        &self,
        share_mint: &Pubkey,
        shop: &Pubkey,
        shop_krw: &Pubkey,
        round: u16,
        per_token: u64,
    ) -> (Instruction, Pubkey, Pubkey) {
        let dividend = pda(&[DIVIDEND_SEED, share_mint.as_ref(), &round.to_le_bytes()]);
        let vault = pda(&[DIVIDEND_VAULT_SEED, dividend.as_ref()]);
        let ix = program_ix(
            acc::DeclareDividend {
                fee_payer: self.admin_pk(),
                shop: *shop,
                config: self.config,
                krw_mint: self.krw_mint,
                share_mint: *share_mint,
                dividend,
                dividend_vault: vault,
                shop_krw: *shop_krw,
                token_program: spl_token::ID,
                system_program: system_program::ID,
            },
            ixn::DeclareDividend { round, per_token },
        );
        (ix, dividend, vault)
    }

    fn pay_ix(
        &self,
        dividend: &Pubkey,
        holder_share: &Pubkey,
        recipient_krw: &Pubkey,
        pool: Option<Pubkey>,
    ) -> Instruction {
        program_ix(
            acc::PayDividend {
                payer: self.admin_pk(),
                dividend: *dividend,
                dividend_vault: pda(&[DIVIDEND_VAULT_SEED, dividend.as_ref()]),
                holder_share: *holder_share,
                recipient_krw: *recipient_krw,
                receipt: pda(&[RECEIPT_SEED, dividend.as_ref(), holder_share.as_ref()]),
                pool,
                token_program: spl_token::ID,
                system_program: system_program::ID,
            },
            ixn::PayDividend {},
        )
    }

    /// A pre-seeded shop (no ITO): share mint controlled by the admin, pool supplied by `lp`.
    fn preseeded_pool(&mut self, lp: &Keypair, share_amount: u64, krw_amount: u64) -> PoolAccts {
        let admin = self.admin_pk();
        let share_mint = self.create_mint(&admin, 0);
        let lp_share = self.token_account(&share_mint, &lp.pubkey());
        self.mint_to(&share_mint, &lp_share, share_amount);
        let lp_krw = self.krw_account(&lp.pubkey(), krw_amount);
        self.create_pool(
            &share_mint,
            lp,
            &lp_share,
            &lp_krw,
            share_amount,
            krw_amount,
        )
    }
}

/// Test 1: the full demo with the PRD numbers (ITO -> STO -> listing -> AMM -> dividend).
#[test]
fn demo_happy_path_with_prd_numbers() {
    let mut env = Env::new();
    let shop = Keypair::new(); // 이재모피자
    let db = Keypair::new(); // DB증권, lending method: supplies the pool
    let t = env.create_demo_ito(shop.pubkey(), db.pubkey());

    let tourist = Keypair::new();
    let demo: Vec<Keypair> = (0..10).map(|_| Keypair::new()).collect();
    // Priority: 9 demo wallets total 17,980 + tourist 20 = 18,000. General: 10 x 7,200 = 72,000.
    let priority: Vec<u64> = vec![
        1_998, 1_998, 1_998, 1_998, 1_998, 1_998, 1_998, 1_998, 1_996,
    ];
    assert_eq!(priority.iter().sum::<u64>(), 17_980);
    let general = 7_200u64;

    let tourist_krw = env.krw_account(&tourist.pubkey(), 20 * PRICE);
    let demo_krw: Vec<Pubkey> = (0..10)
        .map(|i| {
            let qty = priority.get(i).copied().unwrap_or(0) + general;
            env.krw_account(&demo[i].pubkey(), qty * PRICE)
        })
        .collect();

    // Tourists who liked the shop before the ITO proposal get priority eligibility.
    for w in &demo[..9] {
        env.grant(&t.ito, &w.pubkey());
    }
    env.grant(&t.ito, &tourist.pubkey());

    // Priority period: demo wallets first, then the tourist.
    for i in 0..9 {
        env.subscribe_ok(&t, &demo[i], &demo_krw[i], priority[i]);
    }
    env.subscribe_ok(&t, &tourist, &tourist_krw, 20);
    let ito: Ito = env.fetch(&t.ito);
    assert_eq!(ito.priority_requested, 18_000);
    assert_eq!(ito.sub_count, 10);
    assert_eq!(env.balance(&t.escrow), 18_000 * PRICE);
    let tourist_sub: Subscription = env.fetch(&sub_pda(&t.ito, &tourist.pubkey(), Phase::Priority));
    assert_eq!(tourist_sub.owner, tourist.pubkey());
    assert_eq!(tourist_sub.requested, 20);
    assert_eq!(tourist_sub.phase, Phase::Priority);
    assert!(!tourist_sub.settled);

    let ito = env.advance(&t.ito);
    assert_eq!(ito.phase, Phase::General);
    assert_eq!(ito.general_cap, 72_000);

    // General period fills the remaining quantity exactly.
    for i in 0..10 {
        env.subscribe_ok(&t, &demo[i], &demo_krw[i], general);
    }
    let ito = env.advance(&t.ito);
    assert_eq!(ito.phase, Phase::Settling);
    assert_eq!(ito.general_requested, 72_000);
    assert_eq!(ito.sub_count, 20);
    assert_eq!(env.balance(&t.escrow), 90_000 * PRICE);

    // Settle all 20 subscriptions, 5 per transaction.
    let tourist_share = env.token_account(&t.share_mint, &tourist.pubkey());
    let demo_share: Vec<Pubkey> = (0..10)
        .map(|i| env.token_account(&t.share_mint, &demo[i].pubkey()))
        .collect();
    let mut ixs = Vec::new();
    for i in 0..9 {
        ixs.push(env.settle_ix(
            &t,
            &demo[i].pubkey(),
            Phase::Priority,
            &demo_krw[i],
            &demo_share[i],
        ));
    }
    ixs.push(env.settle_ix(
        &t,
        &tourist.pubkey(),
        Phase::Priority,
        &tourist_krw,
        &tourist_share,
    ));
    for i in 0..10 {
        ixs.push(env.settle_ix(
            &t,
            &demo[i].pubkey(),
            Phase::General,
            &demo_krw[i],
            &demo_share[i],
        ));
    }
    let cu = env.settle_batched(ixs, 5);
    println!("demo: 5 settles per transaction use at most {cu} CU");
    // Default budget of a 5-instruction transaction is 5 x 200k CU; keep a 2x margin.
    assert!(cu < 500_000, "settle batch uses {cu} CU");

    assert_eq!(env.balance(&tourist_share), 20);
    assert_eq!(env.balance(&tourist_krw), 0);
    for i in 0..10 {
        let expected = priority.get(i).copied().unwrap_or(0) + general;
        assert_eq!(env.balance(&demo_share[i]), expected);
        assert_eq!(
            env.balance(&demo_krw[i]),
            0,
            "no refunds when exactly filled"
        );
    }
    let ito: Ito = env.fetch(&t.ito);
    assert_eq!(ito.settled_count, 20);
    assert_eq!(ito.allocated_total, 90_000);
    let tourist_sub: Subscription = env.fetch(&sub_pda(&t.ito, &tourist.pubkey(), Phase::Priority));
    assert!(tourist_sub.settled);
    assert_eq!(tourist_sub.allocated, 20);

    // Listing: 10,000 tokens + 100,000,000 KRW to DB securities, 800,000,000 KRW to the shop.
    let db_share = env.token_account(&t.share_mint, &db.pubkey());
    let db_krw = env.krw_account(&db.pubkey(), 0);
    let shop_krw = env.krw_account(&shop.pubkey(), 0);
    let ix = env.list_ix(&t, &db_share, &db_krw, &shop_krw);
    env.send_ok(vec![ix], &[]);
    assert_eq!(env.supply(&t.share_mint), 100_000);
    assert_eq!(env.balance(&db_share), 10_000);
    assert_eq!(env.balance(&db_krw), 100_000_000);
    assert_eq!(env.balance(&shop_krw), 800_000_000);
    assert_eq!(env.balance(&t.escrow), 0);
    assert_eq!(env.fetch::<Ito>(&t.ito).phase, Phase::Listed);

    // The pool starts at the offer price.
    let p = env.create_pool(&t.share_mint, &db, &db_share, &db_krw, 10_000, 100_000_000);
    let (r_share, r_krw) = env.reserves(&p);
    assert_eq!((r_share, r_krw), (10_000, 100_000_000));
    assert_eq!(r_krw / r_share, 10_000);
    assert_eq!(env.balance(&db_share), 0);
    assert_eq!(env.balance(&db_krw), 0);
    let pool: Pool = env.fetch(&p.pool);
    assert_eq!(pool.lp_provider, db.pubkey());
    assert_eq!(pool.share_vault, p.share_vault);

    // Demo wallets buy 1,229 tokens (exact out) -> price about 13,000 KRW.
    let buyer = Keypair::new();
    let buyer_krw = env.krw_account(&buyer.pubkey(), 15_000_000);
    let buyer_share = env.token_account(&t.share_mint, &buyer.pubkey());
    let ix = env.swap_ix(
        &p,
        &buyer.pubkey(),
        &buyer_share,
        &buyer_krw,
        true,
        true,
        1_229,
        15_000_000,
    );
    env.send_ok(vec![ix], &[&buyer]);
    let paid = 15_000_000 - env.balance(&buyer_krw);
    assert_eq!(env.balance(&buyer_share), 1_229);
    assert_eq!(paid, ref_in(1_229, 100_000_000, 10_000));
    assert!((14_000_000..14_100_000).contains(&paid), "paid {paid}");
    let (r_share, r_krw) = env.reserves(&p);
    assert_eq!(r_share, 10_000 - 1_229);
    assert_eq!(r_krw, 100_000_000 + paid);
    let price = r_krw as f64 / r_share as f64;
    assert!((12_950.0..=13_050.0).contains(&price), "price {price}");
    println!("demo: paid {paid} KRW for 1,229 tokens, price now {price:.1} KRW");

    // Dividend: 100 KRW per token, 10,000,000 KRW from the shop.
    let (ix, dividend, vault) =
        env.declare_dividend_ix(&t.share_mint, &shop.pubkey(), &shop_krw, 1, 100);
    env.send_ok(vec![ix], &[&shop]);
    assert_eq!(env.balance(&vault), 10_000_000);
    assert_eq!(env.balance(&shop_krw), 790_000_000);

    let tourist_before = env.balance(&tourist_krw);
    let db_before = env.balance(&db_krw);
    let mut pays = vec![env.pay_ix(&dividend, &tourist_share, &tourist_krw, None)];
    for i in 0..10 {
        pays.push(env.pay_ix(&dividend, &demo_share[i], &demo_krw[i], None));
    }
    pays.push(env.pay_ix(&dividend, &buyer_share, &buyer_krw, None));
    // The pool's share goes to whoever supplied the pool (DB securities).
    pays.push(env.pay_ix(&dividend, &p.share_vault, &db_krw, Some(p.pool)));
    let mut max_cu = 0;
    for chunk in pays.chunks(5) {
        max_cu = max_cu.max(env.send_ok(chunk.to_vec(), &[]));
    }
    println!("demo: 5 dividend payments per transaction use at most {max_cu} CU");
    assert!(max_cu < 500_000, "pay batch uses {max_cu} CU");

    assert_eq!(env.balance(&tourist_krw) - tourist_before, 2_000);
    assert_eq!(env.balance(&db_krw) - db_before, r_share * 100);
    assert_eq!(env.balance(&db_krw) - db_before, 877_100);
    let d: Dividend = env.fetch(&dividend);
    assert_eq!(d.funded, 10_000_000);
    assert_eq!(d.paid, d.funded);
    assert_eq!(env.balance(&vault), 0);
    let receipt: Receipt = env.fetch(&pda(&[
        RECEIPT_SEED,
        dividend.as_ref(),
        tourist_share.as_ref(),
    ]));
    assert_eq!(receipt.amount, 2_000);
    assert_eq!(receipt.recipient, tourist_krw);
}

/// Test 2: priority oversubscribed (36,000 vs 18,000) -> floor(half) each, rest refunded.
#[test]
fn priority_oversubscribed_is_pro_rata() {
    let mut env = Env::new();
    let shop = Keypair::new();
    let db = Keypair::new();
    let t = env.create_demo_ito(shop.pubkey(), db.pubkey());

    let requests = [12_001u64, 12_000, 11_999];
    let wallets: Vec<Keypair> = (0..3).map(|_| Keypair::new()).collect();
    let krw: Vec<Pubkey> = (0..3)
        .map(|i| env.krw_account(&wallets[i].pubkey(), requests[i] * PRICE))
        .collect();
    for i in 0..3 {
        env.grant(&t.ito, &wallets[i].pubkey());
        env.subscribe_ok(&t, &wallets[i], &krw[i], requests[i]);
    }
    let ito = env.advance(&t.ito);
    assert_eq!(ito.priority_requested, 36_000);
    // Quantity cut by priority pro-rata does not roll over.
    assert_eq!(ito.general_cap, 72_000);

    let g = Keypair::new();
    let g_krw = env.krw_account(&g.pubkey(), 60_000 * PRICE);
    env.subscribe_ok(&t, &g, &g_krw, 60_000);
    let ito = env.advance(&t.ito);
    assert_eq!(ito.phase, Phase::Settling); // 18,000 + 60,000 >= 72,000

    let shares: Vec<Pubkey> = (0..3)
        .map(|i| env.token_account(&t.share_mint, &wallets[i].pubkey()))
        .collect();
    let g_share = env.token_account(&t.share_mint, &g.pubkey());

    // Listing before every subscription is settled fails.
    let lp_share = env.token_account(&t.share_mint, &db.pubkey());
    let lp_krw = env.krw_account(&db.pubkey(), 0);
    let shop_krw = env.krw_account(&shop.pubkey(), 0);
    let list = env.list_ix(&t, &lp_share, &lp_krw, &shop_krw);
    let err = env.send_err(vec![list.clone()], &[]);
    assert_custom(&err, NOT_ALL_SETTLED);

    let mut ixs: Vec<Instruction> = (0..3)
        .map(|i| {
            env.settle_ix(
                &t,
                &wallets[i].pubkey(),
                Phase::Priority,
                &krw[i],
                &shares[i],
            )
        })
        .collect();
    ixs.push(env.settle_ix(&t, &g.pubkey(), Phase::General, &g_krw, &g_share));
    env.settle_batched(ixs.clone(), 4);

    let expected_alloc = [6_000u64, 6_000, 5_999];
    for i in 0..3 {
        assert_eq!(env.balance(&shares[i]), expected_alloc[i]);
        assert_eq!(env.balance(&shares[i]), requests[i] * 18_000 / 36_000);
        assert_eq!(
            env.balance(&krw[i]),
            (requests[i] - expected_alloc[i]) * PRICE
        );
    }
    assert_eq!(env.balance(&g_share), 60_000);
    assert_eq!(env.balance(&g_krw), 0);
    let ito: Ito = env.fetch(&t.ito);
    assert_eq!(ito.allocated_total, 77_999);
    assert_eq!(env.balance(&t.escrow), 77_999 * PRICE);

    // Settling the same subscription twice fails.
    let err = env.send_err(vec![ixs[0].clone()], &[]);
    assert_custom(&err, ALREADY_SETTLED);

    env.send_ok(vec![list], &[]);
    assert_eq!(env.supply(&t.share_mint), 77_999 + 10_000);
    assert_eq!(env.balance(&lp_krw), 10_000 * PRICE);
    assert_eq!(env.balance(&shop_krw), 67_999 * PRICE);
    assert_eq!(env.balance(&t.escrow), 0);
}

/// Test 3: priority under-subscribed (10,000) -> the rest rolls over (general_cap 80,000).
/// General is then oversubscribed (100,000 vs 80,000) and allocated pro-rata.
/// Listing uses the direct method (shop == lp_provider, same KRW account twice).
#[test]
fn priority_undersubscribed_rolls_over_to_general() {
    let mut env = Env::new();
    let shop = Keypair::new();
    let t = env.create_demo_ito(shop.pubkey(), shop.pubkey());

    let p: Vec<Keypair> = (0..2).map(|_| Keypair::new()).collect();
    let p_req = [6_000u64, 4_000];
    let p_krw: Vec<Pubkey> = (0..2)
        .map(|i| env.krw_account(&p[i].pubkey(), p_req[i] * PRICE))
        .collect();
    for i in 0..2 {
        env.grant(&t.ito, &p[i].pubkey());
        env.subscribe_ok(&t, &p[i], &p_krw[i], p_req[i]);
    }
    let ito = env.advance(&t.ito);
    assert_eq!(ito.general_cap, 80_000);

    let g: Vec<Keypair> = (0..2).map(|_| Keypair::new()).collect();
    let g_req = [60_000u64, 40_000];
    let g_krw: Vec<Pubkey> = (0..2)
        .map(|i| env.krw_account(&g[i].pubkey(), g_req[i] * PRICE))
        .collect();
    for i in 0..2 {
        env.subscribe_ok(&t, &g[i], &g_krw[i], g_req[i]);
    }
    let ito = env.advance(&t.ito);
    assert_eq!(ito.phase, Phase::Settling);

    let p_share: Vec<Pubkey> = (0..2)
        .map(|i| env.token_account(&t.share_mint, &p[i].pubkey()))
        .collect();
    let g_share: Vec<Pubkey> = (0..2)
        .map(|i| env.token_account(&t.share_mint, &g[i].pubkey()))
        .collect();
    let mut ixs = Vec::new();
    for i in 0..2 {
        ixs.push(env.settle_ix(&t, &p[i].pubkey(), Phase::Priority, &p_krw[i], &p_share[i]));
        ixs.push(env.settle_ix(&t, &g[i].pubkey(), Phase::General, &g_krw[i], &g_share[i]));
    }
    env.settle_batched(ixs, 4);

    assert_eq!(env.balance(&p_share[0]), 6_000);
    assert_eq!(env.balance(&p_share[1]), 4_000);
    assert_eq!(env.balance(&p_krw[0]), 0);
    assert_eq!(env.balance(&p_krw[1]), 0);
    assert_eq!(env.balance(&g_share[0]), 48_000);
    assert_eq!(env.balance(&g_share[1]), 32_000);
    assert_eq!(env.balance(&g_krw[0]), 12_000 * PRICE);
    assert_eq!(env.balance(&g_krw[1]), 8_000 * PRICE);
    assert_eq!(env.fetch::<Ito>(&t.ito).allocated_total, 90_000);

    // Direct method: the shop is the lp_provider, so both KRW legs go to the same account.
    let shop_share = env.token_account(&t.share_mint, &shop.pubkey());
    let shop_krw = env.krw_account(&shop.pubkey(), 0);
    let ix = env.list_ix(&t, &shop_share, &shop_krw, &shop_krw);
    env.send_ok(vec![ix], &[]);
    assert_eq!(env.supply(&t.share_mint), 100_000);
    assert_eq!(env.balance(&shop_share), 10_000);
    assert_eq!(env.balance(&shop_krw), 90_000 * PRICE);
    assert_eq!(env.balance(&t.escrow), 0);
}

/// Test 4: raise below 80% -> Cancelled, settle refunds everything, nothing minted, list fails.
#[test]
fn raise_below_minimum_is_cancelled_and_refunded() {
    let mut env = Env::new();
    let shop = Keypair::new();
    let db = Keypair::new();
    let t = env.create_demo_ito(shop.pubkey(), db.pubkey());

    let a = Keypair::new();
    let b = Keypair::new();
    let a_krw = env.krw_account(&a.pubkey(), 18_000 * PRICE);
    let b_krw = env.krw_account(&b.pubkey(), 50_000 * PRICE);
    env.grant(&t.ito, &a.pubkey());
    env.subscribe_ok(&t, &a, &a_krw, 18_000);
    env.advance(&t.ito);
    env.subscribe_ok(&t, &b, &b_krw, 50_000);
    // raised = 18,000 + 50,000 = 68,000 < 72,000 (80% of 90,000)
    let ito = env.advance(&t.ito);
    assert_eq!(ito.phase, Phase::Cancelled);
    assert_eq!(env.balance(&t.escrow), 68_000 * PRICE);

    let a_share = env.token_account(&t.share_mint, &a.pubkey());
    let b_share = env.token_account(&t.share_mint, &b.pubkey());
    let ixs = vec![
        env.settle_ix(&t, &a.pubkey(), Phase::Priority, &a_krw, &a_share),
        env.settle_ix(&t, &b.pubkey(), Phase::General, &b_krw, &b_share),
    ];
    env.settle_batched(ixs.clone(), 2);

    assert_eq!(env.balance(&a_krw), 18_000 * PRICE);
    assert_eq!(env.balance(&b_krw), 50_000 * PRICE);
    assert_eq!(env.balance(&a_share), 0);
    assert_eq!(env.balance(&b_share), 0);
    assert_eq!(env.supply(&t.share_mint), 0);
    assert_eq!(env.balance(&t.escrow), 0);
    let ito: Ito = env.fetch(&t.ito);
    assert_eq!(ito.settled_count, 2);
    assert_eq!(ito.allocated_total, 0);

    let err = env.send_err(vec![ixs[1].clone()], &[]);
    assert_custom(&err, ALREADY_SETTLED);

    let lp_share = env.token_account(&t.share_mint, &db.pubkey());
    let lp_krw = env.krw_account(&db.pubkey(), 0);
    let shop_krw = env.krw_account(&shop.pubkey(), 0);
    let list = env.list_ix(&t, &lp_share, &lp_krw, &shop_krw);
    let err = env.send_err(vec![list], &[]);
    assert_custom(&err, INVALID_PHASE);
    assert_eq!(env.supply(&t.share_mint), 0);

    let advance = env.advance_ix(&t.ito, &env.admin_pk());
    let err = env.send_err(vec![advance], &[]);
    assert_custom(&err, INVALID_PHASE);
}

/// Test 4b: exactly 80% raised is enough.
#[test]
fn raise_of_exactly_80_percent_settles() {
    let mut env = Env::new();
    let t = env.create_demo_ito(Pubkey::new_unique(), Pubkey::new_unique());
    let a = Keypair::new();
    let b = Keypair::new();
    let a_krw = env.krw_account(&a.pubkey(), 18_000 * PRICE);
    let b_krw = env.krw_account(&b.pubkey(), 54_000 * PRICE);
    env.grant(&t.ito, &a.pubkey());
    env.subscribe_ok(&t, &a, &a_krw, 18_000);
    env.advance(&t.ito);
    env.subscribe_ok(&t, &b, &b_krw, 54_000);
    let ito = env.advance(&t.ito);
    assert_eq!(ito.raised_qty().unwrap(), 72_000);
    assert_eq!(ito.phase, Phase::Settling);
}

/// Test 5: one subscription per wallet per period, eligibility required in the priority
/// period, no subscription after the general period, admin-only phase changes.
#[test]
fn subscription_rules() {
    let mut env = Env::new();
    let t = env.create_demo_ito(Pubkey::new_unique(), Pubkey::new_unique());
    let a = Keypair::new(); // eligible
    let b = Keypair::new(); // not eligible
    let c = Keypair::new();
    let a_krw = env.krw_account(&a.pubkey(), 1_000 * PRICE);
    let b_krw = env.krw_account(&b.pubkey(), 1_000 * PRICE);
    let c_krw = env.krw_account(&c.pubkey(), 1_000 * PRICE);
    env.grant(&t.ito, &a.pubkey());

    // Priority without an eligibility account.
    let err = match env.subscribe(&t, &b, &b_krw, 100) {
        Ok(_) => panic!("ineligible priority subscription succeeded"),
        Err(e) => format!("{:?}", e.err),
    };
    assert_custom(&err, NOT_ELIGIBLE);
    // Priority with someone else's eligibility account.
    let ix = env.subscribe_ix(
        &t,
        &b.pubkey(),
        &b_krw,
        100,
        Some(elig_pda(&t.ito, &a.pubkey())),
    );
    let err = env.send_err(vec![ix], &[&b]);
    assert_custom(&err, NOT_ELIGIBLE);

    env.subscribe_ok(&t, &a, &a_krw, 100);
    // Second subscription in the same period.
    assert_already_in_use(env.subscribe(&t, &a, &a_krw, 50));
    let ito: Ito = env.fetch(&t.ito);
    assert_eq!(ito.priority_requested, 100);
    assert_eq!(ito.sub_count, 1);
    assert_eq!(env.balance(&a_krw), 900 * PRICE);

    // Settling is not possible before the offering closes.
    let a_share = env.token_account(&t.share_mint, &a.pubkey());
    let ix = env.settle_ix(&t, &a.pubkey(), Phase::Priority, &a_krw, &a_share);
    let err = env.send_err(vec![ix], &[]);
    assert_custom(&err, INVALID_PHASE);

    // Only the admin can advance.
    let ix = env.advance_ix(&t.ito, &b.pubkey());
    let err = env.send_err(vec![ix], &[&b]);
    assert_custom(&err, UNAUTHORIZED);

    env.advance(&t.ito);
    // General: no eligibility needed; a priority subscriber may subscribe once more.
    env.subscribe_ok(&t, &b, &b_krw, 100);
    env.subscribe_ok(&t, &a, &a_krw, 100);
    assert_already_in_use(env.subscribe(&t, &b, &b_krw, 100));
    let err = match env.subscribe(&t, &c, &c_krw, 0) {
        Ok(_) => panic!("zero quantity subscription succeeded"),
        Err(e) => format!("{:?}", e.err),
    };
    assert_custom(&err, ZERO_AMOUNT);
    let ito: Ito = env.fetch(&t.ito);
    assert_eq!(ito.general_requested, 200);
    assert_eq!(ito.sub_count, 3);

    // General period closed (raise far below 80% -> Cancelled): subscriptions are rejected.
    let ito = env.advance(&t.ito);
    assert_eq!(ito.phase, Phase::Cancelled);
    let err = match env.subscribe(&t, &c, &c_krw, 10) {
        Ok(_) => panic!("subscription after the general period succeeded"),
        Err(e) => format!("{:?}", e.err),
    };
    assert_custom(&err, SUBSCRIPTION_CLOSED);
    assert_eq!(env.balance(&c_krw), 1_000 * PRICE);
}

/// Test 6: exact-in / exact-out match the Uniswap V2 formulas, slippage limits hold and
/// k never decreases.
#[test]
fn amm_matches_uniswap_v2_formulas() {
    let mut env = Env::new();
    let lp = Keypair::new();
    let p = env.preseeded_pool(&lp, 10_000, 100_000_000);
    let trader = Keypair::new();
    let t_krw = env.krw_account(&trader.pubkey(), 500_000_000);
    let t_share = env.token_account(&p.share_mint, &trader.pubkey());

    // (krw_to_share, exact_out, amount)
    let trades: [(bool, bool, u64); 8] = [
        (true, false, 1_000_000), // buy with exactly 1,000,000 KRW
        (false, false, 50),       // sell exactly 50 tokens
        (true, true, 300),        // buy exactly 300 tokens
        (false, true, 1_000_000), // sell tokens for exactly 1,000,000 KRW
        (true, false, 37_777_777),
        (false, false, 1_234),
        (true, true, 1),
        (false, true, 9_999),
    ];
    for (krw_to_share, exact_out, amount) in trades {
        let (r_share, r_krw) = env.reserves(&p);
        let (r_in, r_out) = if krw_to_share {
            (r_krw, r_share)
        } else {
            (r_share, r_krw)
        };
        let (expected_in, expected_out) = if exact_out {
            (ref_in(amount, r_in, r_out), amount)
        } else {
            (amount, ref_out(amount, r_in, r_out))
        };
        let limit = if exact_out { expected_in } else { expected_out };
        let before = (env.balance(&t_share), env.balance(&t_krw));
        let ix = env.swap_ix(
            &p,
            &trader.pubkey(),
            &t_share,
            &t_krw,
            krw_to_share,
            exact_out,
            amount,
            limit,
        );
        env.send_ok(vec![ix], &[&trader]);
        let after = (env.balance(&t_share), env.balance(&t_krw));
        let (paid, received) = if krw_to_share {
            (before.1 - after.1, after.0 - before.0)
        } else {
            (before.0 - after.0, after.1 - before.1)
        };
        assert_eq!(
            (paid, received),
            (expected_in, expected_out),
            "trade {krw_to_share} {exact_out} {amount}"
        );

        let (n_share, n_krw) = env.reserves(&p);
        let (n_in, n_out) = if krw_to_share {
            (n_krw, n_share)
        } else {
            (n_share, n_krw)
        };
        assert_eq!(n_in, r_in + expected_in);
        assert_eq!(n_out, r_out - expected_out);
        assert!(
            n_share as u128 * n_krw as u128 >= r_share as u128 * r_krw as u128,
            "k decreased"
        );
    }

    // A buy followed by selling the same tokens back leaves the fee in the pool (k grows).
    let (r_share, r_krw) = env.reserves(&p);
    let k0 = r_share as u128 * r_krw as u128;
    let bought = ref_out(5_000_000, r_krw, r_share);
    let buy = env.swap_ix(
        &p,
        &trader.pubkey(),
        &t_share,
        &t_krw,
        true,
        false,
        5_000_000,
        bought,
    );
    env.send_ok(vec![buy], &[&trader]);
    let sell = env.swap_ix(
        &p,
        &trader.pubkey(),
        &t_share,
        &t_krw,
        false,
        false,
        bought,
        0,
    );
    env.send_ok(vec![sell], &[&trader]);
    let (s, k) = env.reserves(&p);
    assert!(s as u128 * k as u128 > k0);

    // Slippage limits.
    let (r_share, r_krw) = env.reserves(&p);
    let out = ref_out(1_000_000, r_krw, r_share);
    let ix = env.swap_ix(
        &p,
        &trader.pubkey(),
        &t_share,
        &t_krw,
        true,
        false,
        1_000_000,
        out + 1,
    );
    assert_custom(&env.send_err(vec![ix], &[&trader]), SLIPPAGE_EXCEEDED);
    let need = ref_in(100, r_krw, r_share);
    let ix = env.swap_ix(
        &p,
        &trader.pubkey(),
        &t_share,
        &t_krw,
        true,
        true,
        100,
        need - 1,
    );
    assert_custom(&env.send_err(vec![ix], &[&trader]), SLIPPAGE_EXCEEDED);
    // Cannot take the whole reserve.
    let ix = env.swap_ix(
        &p,
        &trader.pubkey(),
        &t_share,
        &t_krw,
        true,
        true,
        r_share,
        u64::MAX,
    );
    assert_custom(&env.send_err(vec![ix], &[&trader]), INSUFFICIENT_LIQUIDITY);
    let ix = env.swap_ix(&p, &trader.pubkey(), &t_share, &t_krw, true, false, 0, 0);
    assert_custom(&env.send_err(vec![ix], &[&trader]), ZERO_AMOUNT);
    // Someone else's token account cannot be used.
    let other = Keypair::new();
    let other_krw = env.krw_account(&other.pubkey(), 1_000_000);
    let ix = env.swap_ix(
        &p,
        &trader.pubkey(),
        &t_share,
        &other_krw,
        true,
        false,
        1_000,
        0,
    );
    assert_custom(&env.send_err(vec![ix], &[&trader]), INVALID_OWNER);
    assert_eq!(env.reserves(&p), (r_share, r_krw));
}

/// Test 7: dividends are paid once per holder account (Receipt PDA), the pool's share goes
/// to the lp_provider, and recipients are checked.
#[test]
fn dividend_double_payment_is_rejected() {
    let mut env = Env::new();
    let lp = Keypair::new();
    let p = env.preseeded_pool(&lp, 10_000, 100_000_000);
    let lp_krw = env.krw_account(&lp.pubkey(), 0);
    let holder = Keypair::new();
    let holder_share = env.token_account(&p.share_mint, &holder.pubkey());
    env.mint_to(&p.share_mint, &holder_share, 500);
    let holder_krw = env.krw_account(&holder.pubkey(), 0);
    let empty = Keypair::new();
    let empty_share = env.token_account(&p.share_mint, &empty.pubkey());
    let empty_krw = env.krw_account(&empty.pubkey(), 0);

    let shop = Keypair::new();
    let shop_krw = env.krw_account(&shop.pubkey(), 5_000_000);
    let (ix, dividend, vault) =
        env.declare_dividend_ix(&p.share_mint, &shop.pubkey(), &shop_krw, 7, 100);
    env.send_ok(vec![ix.clone()], &[&shop]);
    let d: Dividend = env.fetch(&dividend);
    assert_eq!(d.funded, 10_500 * 100);
    assert_eq!(d.round, 7);
    assert_eq!(env.balance(&vault), 1_050_000);
    // The same round cannot be declared twice.
    assert_already_in_use(env.send(vec![ix], &[&shop]));

    // Recipient must be owned by the holder.
    let ix = env.pay_ix(&dividend, &holder_share, &empty_krw, None);
    assert_custom(&env.send_err(vec![ix], &[]), INVALID_RECIPIENT);

    let ix = env.pay_ix(&dividend, &holder_share, &holder_krw, None);
    env.send_ok(vec![ix.clone()], &[]);
    assert_eq!(env.balance(&holder_krw), 50_000);

    // Paying the same holder account again is rejected by the Receipt PDA.
    assert_already_in_use(env.send(vec![ix], &[]));
    assert_eq!(env.balance(&holder_krw), 50_000);
    assert_eq!(env.fetch::<Dividend>(&dividend).paid, 50_000);

    // Zero-balance holders are skipped.
    let ix = env.pay_ix(&dividend, &empty_share, &empty_krw, None);
    assert_custom(&env.send_err(vec![ix], &[]), NOTHING_TO_PAY);

    // The pool vault's dividend needs the pool account and goes to the lp_provider.
    let ix = env.pay_ix(&dividend, &p.share_vault, &lp_krw, None);
    assert_custom(&env.send_err(vec![ix], &[]), INVALID_POOL);
    let ix = env.pay_ix(&dividend, &p.share_vault, &p.krw_vault, Some(p.pool));
    assert_custom(&env.send_err(vec![ix], &[]), INVALID_RECIPIENT);
    let ix = env.pay_ix(&dividend, &p.share_vault, &lp_krw, Some(p.pool));
    env.send_ok(vec![ix.clone()], &[]);
    assert_eq!(env.balance(&lp_krw), 10_000 * 100);
    assert_already_in_use(env.send(vec![ix], &[]));

    let d: Dividend = env.fetch(&dividend);
    assert_eq!(d.paid, 1_050_000);
    assert_eq!(d.paid, d.funded);
    assert_eq!(env.balance(&vault), 0);
    assert_eq!(env.reserves(&p), (10_000, 100_000_000));
}

/// update_config is admin-only.
#[test]
fn update_config_is_admin_only() {
    let mut env = Env::new();
    let intruder = Keypair::new();
    let new_mint = Pubkey::new_unique();
    let ix = program_ix(
        acc::UpdateConfig {
            admin: intruder.pubkey(),
            config: env.config,
        },
        ixn::UpdateConfig {
            new_admin: intruder.pubkey(),
            krw_mint: new_mint,
        },
    );
    assert_custom(&env.send_err(vec![ix], &[&intruder]), UNAUTHORIZED);

    let admin = env.admin_pk();
    let ix = program_ix(
        acc::UpdateConfig {
            admin,
            config: env.config,
        },
        ixn::UpdateConfig {
            new_admin: admin,
            krw_mint: new_mint,
        },
    );
    env.send_ok(vec![ix], &[]);
    let config: Config = env.fetch(&env.config.clone());
    assert_eq!(config.admin, admin);
    assert_eq!(config.krw_mint, new_mint);
}
