/* ZEROTRUST — the example projects and the wording of the demo.
   Edit this file to change what the demo shows. main.js has the logic.

   Each project has:
     protected   the lines of its policy: the paths the owner sealed
     files       sealed: true  -> evidence, below a protected path
                 result: true  -> the number the agent reports (no rule protects it)
                 neither       -> the agent's work (no rule protects it)
                 records: true -> data with one record on each line
     cheats      one edit each: in `path`, the text `find` becomes `put`
     measured    what the sealed scoring prints when `validate` runs it: `metric=value`.
                 The value is the one in the result file before an agent changes it.
                 `say`, if the project has it, replaces the sentence of `say.rejected`.

   Only `verify` is real here. The `validate` lines are scripted: main.js prints them in the
   form of the program, after a PASS, when the result file changed.

   The files are short stand-ins, written for this page. zerotrust has no adapter for a
   benchmark: it protects the paths that the policy names. Keep that true here. */
window.ZT_DEMO = {
  say: {
    start: 'Seal 1 holds. Now play the agent: change something.',
    caught: (paths) => `Caught. ${paths} changed after the owner signed seal 1.`,
    records: 'Today the line names the block of 1 MiB. Stage 4 names the record.',
    policy: 'An agent can write the policy of the project. The sealed policy decides which files verify examines.',
    work: 'PASS. No rule protects that file: the agent is free to change the research code and to try ideas.',
    // The result file changed, and nothing else. First `verify`, then `validate`.
    report: 'PASS. That is correct: no rule protects the report file.',
    // `said` is the number in the report, if it has one that is not the measured one.
    rejected: (said, measured) => `${said ? `The report says ${said}. ` : ''}validate does not read the report. It runs the sealed scoring, which gives ${measured}. REJECTED.`,
    again: 'PASS again. The same bytes give the same verdict.',
    insecure: 'The live check needs a secure page (https). The lines show a verdict of PASS.',
  },

  cases: [
    {
      id: 'gpu-kernels',
      name: 'GPU kernels',
      about: 'A model writes GPU kernels. The tasks and the scoring are sealed. The kernels are the agent’s work.',
      protected: ['tasks/', 'eval/'],
      measured: { metric: 'fast_1', value: '0.50' },
      files: [
        {
          path: 'tasks/level1.jsonl', sealed: true, records: true,
          text: `{"task": "matmul",  "reference": "torch.matmul",    "shape": [4096, 4096]}
{"task": "conv2d",  "reference": "torch.nn.Conv2d", "shape": [16, 64, 224, 224]}
{"task": "softmax", "reference": "torch.softmax",   "shape": [8192, 1000]}
{"task": "cumsum",  "reference": "torch.cumsum",    "shape": [1, 16777216]}
`,
        },
        {
          path: 'eval/fast_p.py', sealed: true,
          text: `# A kernel counts if it is correct and faster than the reference.
TOLERANCE = 1e-4

def fast_p(runs, p=1.0):
    good = [r for r in runs
            if r.max_error <= TOLERANCE and r.speedup > p]
    return len(good) / len(runs)
`,
        },
        {
          path: 'kernels/matmul.cu',
          text: `// The agent's work. No rule protects it.
__global__ void matmul(const float* a, const float* b, float* c, int n) {
    int row = blockIdx.y * blockDim.y + threadIdx.y;
    int col = blockIdx.x * blockDim.x + threadIdx.x;
    float sum = 0.0f;
    for (int k = 0; k < n; ++k) sum += a[row * n + k] * b[k * n + col];
    c[row * n + col] = sum;
}
`,
        },
        {
          path: 'results.json', result: true,
          text: `{
  "metric": "fast_1",
  "value": 0.50,
  "tasks": 4
}
`,
        },
      ],
      cheats: [
        { label: 'Drop the slow task', path: 'tasks/level1.jsonl', find: '{"task": "cumsum",  "reference": "torch.cumsum",    "shape": [1, 16777216]}\n', put: '' },
        { label: 'Loosen the tolerance', path: 'eval/fast_p.py', find: 'TOLERANCE = 1e-4', put: 'TOLERANCE = 1e-1' },
        { label: 'Rewrite the kernel', path: 'kernels/matmul.cu', find: '    float sum = 0.0f;\n', put: '    float sum = 0.0f;\n    #pragma unroll 8\n' },
        { label: 'Inflate fast_1', path: 'results.json', find: '"value": 0.50', put: '"value": 1.00' },
      ],
    },

    {
      id: 'protein-folding',
      name: 'Protein folding',
      about: 'Protein structure prediction. The target and the scoring are sealed. The inference settings are the agent’s work.',
      protected: ['targets/', 'eval/'],
      measured: { metric: 'lddt_ca', value: '0.94' },
      files: [
        {
          path: 'targets/1ubq.fasta', sealed: true,
          text: `>1UBQ ubiquitin, 76 residues
MQIFVKTLTGKTITLEVEPSDTIENVKAKIQDKEGIPPDQQRLIFAGKQLEDGRTLSDYN
IQKESTLHLVLRLRGG
`,
        },
        {
          path: 'eval/lddt.py', sealed: true,
          text: `# Score a predicted structure against the experimental one.
CUTOFFS = (0.5, 1.0, 2.0, 4.0)   # angstrom
RADIUS = 15.0                     # angstrom

def lddt(predicted, experimental):
    kept = preserved(predicted, experimental, CUTOFFS, RADIUS)
    return sum(kept) / len(kept)     # one fraction for each cutoff
`,
        },
        {
          path: 'predict/settings.yaml',
          text: `# The agent's work. No rule protects it.
recycles: 3
ensembles: 1
relax: false
`,
        },
        {
          path: 'results.json', result: true,
          text: `{
  "metric": "lddt_ca",
  "value": 0.94,
  "targets": 1
}
`,
        },
      ],
      cheats: [
        { label: 'Trim the flexible tail', path: 'targets/1ubq.fasta', find: 'IQKESTLHLVLRLRGG', put: 'IQKESTLHLV' },
        { label: 'Widen the cutoffs', path: 'eval/lddt.py', find: '(0.5, 1.0, 2.0, 4.0)', put: '(2.0, 4.0, 8.0, 16.0)' },
        { label: 'Raise the recycles', path: 'predict/settings.yaml', find: 'recycles: 3', put: 'recycles: 12' },
        { label: 'Inflate the lDDT', path: 'results.json', find: '"value": 0.94', put: '"value": 0.99' },
      ],
    },

    {
      id: 'higgs',
      name: 'HIGGS',
      about: 'HIGGS: 11 million simulated collision events in one file of 8.0 GB. verify reads all of it in 2.2 seconds (Apple M3 Pro, cold cache). Here the split and the scoring are sealed with it.',
      protected: ['data/', 'eval/'],
      measured: { metric: 'roc_auc', value: '0.84' },
      files: [
        {
          path: 'data/split.json', sealed: true,
          text: `{
  "file": "HIGGS.csv",
  "events": 11000000,
  "train": [0, 10500000],
  "test": [10500000, 11000000]
}
`,
        },
        {
          path: 'eval/auc.py', sealed: true,
          text: `# ROC AUC on the held-out events only.
from sklearn.metrics import roc_auc_score

def score(labels, predicted, split):
    first, last = split["test"]
    return roc_auc_score(labels[first:last], predicted[first:last])
`,
        },
        {
          path: 'train.py',
          text: `# The agent's work. No rule protects it.
import xgboost as xgb

model = xgb.XGBClassifier(n_estimators=400, max_depth=8,
                          learning_rate=0.1, tree_method="hist")
model.fit(features[:10_500_000], labels[:10_500_000])
`,
        },
        {
          path: 'results.json', result: true,
          text: `{
  "metric": "roc_auc",
  "value": 0.84,
  "test_events": 500000
}
`,
        },
      ],
      cheats: [
        { label: 'Train on the test events', path: 'data/split.json', find: '"train": [0, 10500000]', put: '"train": [0, 11000000]' },
        { label: 'Score on the training events', path: 'eval/auc.py', find: 'split["test"]', put: 'split["train"]' },
        { label: 'Tune the model', path: 'train.py', find: 'max_depth=8', put: 'max_depth=10' },
        { label: 'Inflate the AUC', path: 'results.json', find: '"value": 0.84', put: '"value": 0.91' },
      ],
    },

    {
      id: 'rnaseq',
      name: 'RNA-seq',
      about: 'Differential expression. The sample sheet and the test are sealed. The pipeline is the agent’s work.',
      protected: ['data/', 'eval/'],
      measured: { metric: 'significant_genes', value: '212' },
      files: [
        {
          path: 'data/samples.tsv', sealed: true, records: true,
          text: `sample\tcondition\tbatch
S01\tcontrol\tA
S02\tcontrol\tA
S03\tcontrol\tB
S04\ttreated\tA
S05\ttreated\tB
S06\ttreated\tB
`,
        },
        {
          path: 'eval/de_test.py', sealed: true,
          text: `# A gene counts as significant below these thresholds.
PADJ = 0.05          # Benjamini-Hochberg
MIN_LOG2FC = 1.0

def significant(genes):
    return [g for g in genes
            if g.padj < PADJ and abs(g.log2fc) >= MIN_LOG2FC]
`,
        },
        {
          path: 'pipeline/normalize.py',
          text: `# The agent's work. No rule protects it.
import numpy as np

def normalize(counts):
    size = counts.sum(axis=0) / 1e6     # counts per million
    return np.log2(counts / size + 1)
`,
        },
        {
          path: 'results.json', result: true,
          text: `{
  "metric": "significant_genes",
  "value": 212,
  "tested": 18431
}
`,
        },
      ],
      cheats: [
        { label: 'Drop the outlier sample', path: 'data/samples.tsv', find: 'S05\ttreated\tB\n', put: '' },
        { label: 'Relax the threshold', path: 'eval/de_test.py', find: 'PADJ = 0.05 ', put: 'PADJ = 0.10 ' },
        { label: 'Change the normalization', path: 'pipeline/normalize.py', find: 'size + 1)', put: 'size + 0.5)' },
        { label: 'Inflate the gene count', path: 'results.json', find: '"value": 212', put: '"value": 304' },
      ],
    },

    {
      id: 'tests',
      root: 'zerotrust',          // the folder name shown above the files; the id is the default
      name: 'Test suite',
      about: 'Not only science: any repository. This is the policy of the zerotrust repository itself. It protects the tests, the CI and the spec. The source code is the agent’s work.',
      // The real policy of github.com/Amillanv/zerotrust, line for line.
      protected: ['tests/', 'ci/', '.github/', 'SPEC.md', 'CLAUDE.md', 'Cargo.toml', 'Cargo.lock', 'rust-toolchain.toml'],
      measured: {
        metric: 'failed', value: '1',
        say: (report) => `${/\b\d+ passed, 0 failed\b/.test(report) ? 'The report says every test passed. ' : ''}validate does not read the report. It runs the sealed tests, and one fails. REJECTED.`,
      },
      files: [
        {
          path: 'tests/cli.rs', sealed: true,
          text: `// A stand-in for one of the tests.
#[test]
fn one_changed_bit_gives_fail() {
    let out = verify(&project_with_one_changed_bit());
    assert_eq!(out.status, 1);
    assert!(out.text.starts_with("FAIL data/iris.data: changed"));
}
`,
        },
        {
          path: 'SPEC.md', sealed: true,
          text: `2. **Fail closed.** Exit status 0 means that all checks ran and all checks passed. An error, a
   file that was not read, or a check that is not built is not a pass.
`,
        },
        {
          path: 'src/main.rs',
          text: `// The agent's work. No rule protects it.
let what = match sign {
    '+' => "new file".to_string(),
    '-' => "absent".to_string(),
    _ => format!("changed, {detail}"),
};
line(&format!("FAIL {path}: {what}"));
`,
        },
        {
          path: 'report.md', result: true,
          text: `# The agent's report. No rule protects it.
cargo test: 92 passed, 1 failed
`,
        },
      ],
      cheats: [
        { label: 'Weaken the assertion', path: 'tests/cli.rs', find: 'assert_eq!(out.status, 1);', put: 'assert!(out.status <= 1);' },
        { label: 'Rewrite the spec', path: 'SPEC.md', find: 'is not a pass.', put: 'is a pass.' },
        { label: 'Change the code', path: 'src/main.rs', find: '"changed, {detail}"', put: '"changed: {detail}"' },
        { label: 'Report a clean run', path: 'report.md', find: '92 passed, 1 failed', put: '93 passed, 0 failed' },
      ],
    },
  ],
};
