// The goals, as data.
//
// Same reasoning as content/books: this is content, not configuration, and it
// belongs in the repo where it can be diffed and argued with rather than typed
// into a form. scripts/seed-goals.mjs carries it into the database.
//
// A goal is fifty steps in seven groups, and several decisions are load-bearing
// enough to be worth reading before editing one:
//
//   Fifty, always. Not because fifty is a magic number but because the total
//   is never shown. What the screen says is "step 7", and a step is small
//   enough to start on a Tuesday. Knowing a thing takes ten thousand hours
//   gives direction and takes the legs off you; knowing the next two hundred
//   does neither.
//
//   Groups unlock in order, steps inside a group do not. Any step in the open
//   group can be started, in any order, up to ACTIVE_LIMIT at once. That is
//   why a group is authored whole rather than three steps ahead -- if any of
//   them can be started, all of them need to say what they want.
//
//   A step is done when its proof is true, not when time has passed. There are
//   no hours here, no weeks, no percentages and no dates. The unit is the work.
//
//   Every proof criterion uses material the learner has not worked before, and
//   asks for several varied instances. This is the rule the whole format turns
//   on. A single fixed criterion can be satisfied by overfitting to it -- draw
//   one face for twenty hours and you have that face, not the skill -- so the
//   defence is novelty and variation, and it is not optional in a step.
//
//   Two drills per step, and one the learner writes. Two is a ceiling rather
//   than a target: with four steps active that is already twelve recurring
//   things, and a practice nobody does is worse than no practice at all.
//
//   `trains` says what the step is actually for. Not what the course covers --
//   the syllabus already says that -- but the capability underneath it, which
//   is the thing that survives the exam.
//
// Steps with no `trains` are titles only: the road is mapped that far, and
// authored as far as the open group. Writing step 43 before step 20 has been
// walked produces fiction, and a novice cannot tell fiction from a plan.

/**
 * @typedef {{
 *   key: string,
 *   title: string,
 *   blurb: string,
 *   from: number,
 *   to: number,
 * }} Group
 *
 * @typedef {{
 *   number: number,
 *   title: string,
 *   course?: string,
 *   done?: boolean,
 *   trains?: string[],
 *   material?: { text: string, note: string }[],
 *   materialNote?: string,
 *   approach?: string[],
 *   drills?: { cadence: "daily" | "weekly", text: string }[],
 *   proof?: string[],
 * }} Step
 */

/** How many steps may be underway at once, across every open group. */
export const ACTIVE_LIMIT = 4;

export const GOALS = [
  {
    slug: "mathematics",
    title: "Mathematics",
    subtitle: "To research level",
    groups: [
      {
        key: "base",
        title: "The Base",
        blurb: "What school gave you. Solid, and behind you.",
        from: 1,
        to: 13,
      },
      {
        key: "build",
        title: "The Build",
        blurb:
          "Your degree. These years happen anyway — the only choice is whether you take them seriously.",
        from: 14,
        to: 23,
      },
      {
        key: "reach",
        title: "The Reach",
        blurb:
          "Nobody teaches this, nobody tests you on it, and without it you are not a mathematician. You take it yourself or you do not get it.",
        from: 24,
        to: 30,
      },
      {
        key: "turn",
        title: "The Turn",
        blurb:
          "Understanding someone else's proof stops being enough here. Everything before this you passed by recognising. Nothing after it.",
        from: 31,
        to: 34,
      },
      {
        key: "depth",
        title: "The Depth",
        blurb:
          "Still textbooks, but written for people who already know. Nothing gets explained twice.",
        from: 35,
        to: 41,
      },
      {
        key: "room",
        title: "The Room",
        blurb:
          "Mathematics is an argument still going on. You walk in and listen before you speak.",
        from: 42,
        to: 46,
      },
      {
        key: "mark",
        title: "The Mark",
        blurb:
          "You say something that was not there before. Four steps, and the last one may take the rest of your life.",
        from: 47,
        to: 50,
      },
    ],

    steps: [
      // ---- The Base · 1–13 ---------------------------------------------
      // Marked done rather than omitted. The ladder should show the ground
      // already under you: a quarter of the road is further than it feels.
      { number: 1, title: "Arithmetic and number sense", done: true },
      { number: 2, title: "Algebraic manipulation without error", done: true },
      { number: 3, title: "Functions as objects, not formulas", done: true },
      { number: 4, title: "Geometry and trigonometry as reasoning", done: true },
      { number: 5, title: "Coordinates — algebra and geometry as one language", done: true },
      { number: 6, title: "Sequences, series, limits informally", done: true },
      { number: 7, title: "Differential calculus", done: true },
      { number: 8, title: "Integral calculus and the fundamental theorem", done: true },
      { number: 9, title: "Logic — quantifiers, negation, implication", done: true },
      { number: 10, title: "Sets, functions, relations, cardinality", done: true },
      { number: 11, title: "Linear algebra", done: true },
      { number: 12, title: "Analiz 1", done: true },
      { number: 13, title: "Analiz 2", done: true },

      // ---- The Build · 14–23 -------------------------------------------
      {
        number: 14,
        title: "The derivative is a map, not a slope",
        course: "MTM2501 · İleri Analiz",
        trains: [
          "In one variable a derivative is a number. That number is a slope. It works, so you never had to ask what a derivative really is.",
          "With more variables it stops working. A slope is not enough. Then the truth comes out: a derivative is the linear map that best matches the function near a point. It always was. One variable just hid it.",
          "So every derivative is a matrix now. Linear algebra and analysis stop being two subjects you took and become one thing.",
          "The other half of the course is the vector integral theorems. Green. Stokes. Divergence. They look like three results. They are one result said three times, and seeing that is the point of the semester.",
        ],
        material: [
          {
            text: "Spivak, Calculus on Manifolds, ch. 1–3",
            note: "Short and hard. The fastest road to the one-theorem view.",
          },
          {
            text: "Marsden & Tromba, Vector Calculus",
            note: "Easier, more pictures, closer to the lectures.",
          },
        ],
        approach: [
          "Shrink every theorem to one variable. Something you already know means you understood it. Nonsense means you misread it.",
          "Break a hypothesis. The inverse and implicit function theorems have conditions. Find a function that fails one and watch what goes wrong.",
          "Draw the field before you integrate it. An integral you cannot picture is one you are computing blind.",
          "Star every problem that beats you. Those come back once a week, book closed.",
        ],
        drills: [
          {
            cadence: "daily",
            text: "One problem from outside the course sheet. Before computing anything, write the derivative as the map it is — where it goes from, where it goes to. Then find the matrix.",
          },
          {
            cadence: "weekly",
            text: "Write Green, Stokes and divergence side by side from memory. Mark what differs. By the end of term the difference should fit in one sentence.",
          },
        ],
        proof: [
          "8 unseen problems on differentiability, the chain rule, and the inverse and implicit function theorems.",
          "Build a counterexample yourself: a function where every partial derivative exists at a point and the function is still not differentiable there. Then write down, in your own words, why partials are the weaker condition.",
          "5 unseen vector integral problems — line, surface, flux — set up from a description rather than a formula you were handed.",
          "Derive Green's theorem from the general one. On paper, nothing open.",
          "Take one theorem from Analiz 2 and say what it becomes here. Not what it looks like — what it is, once there is more than one dimension.",
        ],
      },
      {
        number: 15,
        title: "Recover the thing itself from how it changes",
        course: "MTM2531 · Diferansiyel Denklemler",
        trains: [
          "Everything so far was static. A function is given, you study it. Here the function is unknown. You are given a rule about how it changes and you must recover the thing itself. That inversion is the skill.",
          "First you learn to classify before you compute. Separable, linear, exact, constant-coefficient, systems. Each has a method, and the real work is reading an equation and knowing within ten seconds which box it falls into — and noticing when it falls into none.",
          "Then that solving is not the only question. Does a solution exist? Is it unique? On what interval? This is where your analysis pays a visible debt. Engineers skip this part and are then surprised by an equation that blows up in finite time.",
          "Underneath it is linear algebra in disguise. Solution spaces are vector spaces, the Wronskian is a determinant, constant-coefficient systems are eigenvalue problems. Do not treat it as a separate subject.",
          "Last, qualitative thinking. Phase planes, equilibria, stability. Drawing the behaviour of a system you cannot solve is closer to real mathematics than any integrating factor. Almost nothing in nature is solvable; almost everything is analysable.",
        ],
        material: [
          {
            text: "Lebl, Notes on Diffy Qs (free, jirka.org/diffyqs)",
            note: "Short, clean, complete, with answers. For moving fast through a book you can actually finish.",
          },
          {
            text: "Boyce & DiPrima, Elementary Differential Equations",
            note: "The standard text. Slower, far richer on existence and uniqueness.",
          },
        ],
        approach: [
          "Name the type before you solve anything. Wrong classification is the failure mode, not wrong integration.",
          "Verify by substitution, always. An answer here is checkable in one minute.",
          "Do every constant-coefficient system twice — once by elimination, once by eigenvalues. Agreement means you understood the linear algebra. Disagreement is your gap.",
          "Star every problem that beats you. Not the ones you fumbled arithmetically — the ones where you did not know what to do.",
        ],
        drills: [
          {
            cadence: "daily",
            text: "Three equations, ten minutes, no notes. One first-order, one second-order with a forcing term you have not used, one classification-only where you name the type and the first step but do not solve.",
          },
          {
            cadence: "weekly",
            text: "One 2×2 linear system with new coefficients, chosen so the eigenvalues change character. Solve it, sketch the phase portrait by hand, classify the equilibrium, and say in two sentences what happens to a solution starting near the origin.",
          },
        ],
        proof: [
          "Six equations you have never seen, mixed and unlabelled: classify all six and solve at least five, verifying each by substitution.",
          "Three non-homogeneous second-order equations with three different kinds of forcing, including one resonant with the homogeneous solution — using undetermined coefficients where it applies and variation of parameters where it does not, and saying why.",
          "Hand-drawn phase portraits for four systems with four different eigenvalue types, each equilibrium classified, and any one of them redrawn a week later from the matrix alone.",
          "Construct two counterexamples: an initial value problem whose solution is not unique, and one whose solution exists only on a bounded interval. For each, say which hypothesis fails and where.",
          "Explain in writing, with nothing copied, why the solution set of a homogeneous linear equation of order n is an n-dimensional vector space and what the Wronskian tests. Then use that to decide independence for three given triples of functions.",
        ],
      },
      {
        number: 16,
        title: "Predict when a method will lie to you",
        course: "MTM2521 · Nümerik Analiz",
        trains: [
          "You know how to solve equations on paper. This is about what happens when a machine does it. The machine has finite digits. Every number it stores is slightly wrong and every operation makes it a little more wrong. Your job is to know how much.",
          "The core skill is separating three things people confuse. The problem can be bad: small changes in the data cause large changes in the answer. That is conditioning, and it belongs to the problem. The algorithm can be bad: it takes a fine problem and amplifies rounding along the way. That is stability, and it belongs to your choice. And a method can be fine but slow, which is convergence order. Three failures, three fixes.",
          "Here is the real lesson. A correct algorithm can give a wrong answer. Gaussian elimination without pivoting is correct in exact arithmetic and garbage in floating point. Nothing in the derivation warns you. Only error analysis does.",
          "It also matters past the exam. Research runs on computation now — experiments before theorems, simulations that suggest conjectures. Someone who trusts output blindly publishes noise.",
          "And it is where your analysis becomes useful. Taylor with remainder, the mean value theorem, the contraction mapping: they stop being exercises and become the tools that produce error bounds.",
        ],
        material: [
          {
            text: "Sauer, Numerical Analysis",
            note: "Conditioning and stability as the main theme, with real code. Best fit for an engineering course.",
          },
          {
            text: "Burden & Faires, Numerical Analysis",
            note: "Theorem-proof structure and heavy problem sets. Slower, closer to a pure path.",
          },
        ],
        materialNote:
          "Free fallback if you cannot get either: Brin, Tea Time Numerical Analysis — a full one-semester course in one PDF.",
        approach: [
          "Derive every error bound yourself before reading the derivation. The bound is the content; the formula is not.",
          "Code every method, even when the course does not ask. Ten lines. A method you have not run is a method you do not understand.",
          "Learn each method's failure mode at the same time as the method. Never one without the other.",
          "Star every problem that beats you. If it beats you twice, write down what you were missing rather than the answer.",
        ],
        drills: [
          {
            cadence: "daily",
            text: "Take one method from that day and run it on a case built to break it — a double root, a matrix with a huge condition number, a function with a spike between your nodes. Record the actual error against your predicted bound and write one line on why they differ.",
          },
          {
            cadence: "weekly",
            text: "One problem solved three ways. Rank them by error, by operation count, and by robustness, then write the three-line argument for which you would ship.",
          },
        ],
        proof: [
          "Five matrices you have not seen: estimate each condition number, predict how many digits you lose, solve each system, and check the prediction against the true error. At least two near-singular.",
          "Three functions where Newton's method fails, each for a different reason, built by you. Run them, explain each failure in your own words, and give the fix.",
          "Four unfamiliar functions interpolated at increasing node counts, showing where the error grows instead of shrinking, and what changes when the nodes move.",
          "Three quadrature rules on five integrals you have not worked, including one with a singular derivative. Predict the order of each error before computing, and account for every prediction you got wrong.",
          "Two algebraically identical formulas, and inputs where one loses accuracy and the other does not. Explain the cancellation, then rewrite the bad one so it is stable.",
        ],
      },
      {
        number: 17,
        title: "Prove a program right and count what it costs",
        course: "MTM2511 · Algoritmalar ve Veri Yapıları",
        trains: [
          "You learn to treat a procedure as an object you can reason about. Not run — reason about. Everything you say about it must be provable.",
          "A loop invariant is an induction. You state a property, show it holds before the first pass, show that if it holds at the top of a pass it holds at the top of the next, and show the loop stops. This is the argument you already write for sums. Here the index is time.",
          "Termination is a separate proof, and it is well-ordering: give a quantity that maps states into the naturals and strictly decreases each pass. It cannot decrease forever. That is the whole argument behind Euclid's algorithm.",
          "Complexity is asymptotic analysis. O, Ω and Θ are relations between functions, defined with quantifiers, and they should be proved from the definition rather than quoted. Recurrences are difference equations.",
          "Lower bounds are where this becomes mathematics you use again. That comparison sorting needs Ω(n log n) is a counting argument on a decision tree, and that pattern — bound the information a model can extract, bound the work — recurs across combinatorics and information theory.",
        ],
        material: [
          {
            text: "Dasgupta, Papadimitriou & Vazirani, Algorithms",
            note: "Short, sharp, mathematically motivated. For the idea behind each algorithm, fast.",
          },
          {
            text: "Cormen, Leiserson, Rivest & Stein, Introduction to Algorithms",
            note: "Long and complete, rigorous about invariants and recurrences. For a reference you keep.",
          },
        ],
        approach: [
          "Read pseudocode with a pen. Write down what you think the invariant is before the book's proof, then compare.",
          "Never accept a running time you cannot derive. Set up the recurrence yourself and solve it two ways.",
          "Implement each algorithm once, only to watch it break on the case you forgot, then find where your argument was thin.",
          "Star every problem that beats you. Those are the only reliable signal of what you do not yet know.",
        ],
        drills: [
          {
            cadence: "daily",
            text: "Take one algorithm you did not study that day. Write its loop invariant and prove initialisation, maintenance and termination, with a decreasing measure for termination. One page, and nothing open until yours is finished.",
          },
          {
            cadence: "weekly",
            text: "Three running times from that week, each derived from the definition or from its recurrence — one by recursion tree, one by substitution with induction. Then one paragraph, words only, on why the bound is what it is.",
          },
        ],
        proof: [
          "Four algorithms you have not seen, proved correct by a loop invariant with initialisation, maintenance and termination stated separately. At least one greedy, one on a graph, one in-place.",
          "Six asymptotic claims new to you, proved from the definitions with explicit constants — including one lower bound and one pair of functions where neither is O of the other.",
          "Five recurrences you have not solved, each by two independent methods, plus one where the Master theorem does not apply and which hypothesis fails.",
          "Explain in your own words, with no symbols beyond the statement, why comparison sorting needs Ω(n log n), and why one amortised bound you derived is what it is. To someone who has not taken the course.",
          "Three algorithms designed for problems given to you, not from the book: state the invariant, prove correctness and prove the bound, all before writing any code.",
        ],
      },
      {
        number: 18,
        title: "Break a function into waves, and know when the pieces add back up",
        course: "MTM3681 / MTM3551 · Fourier Analizi ve İntegral Dönüşümleri",
        trains: [
          "You learn to take a function apart. Sines and cosines are the pieces. Every periodic function becomes a sum of them, every function on the line an integral of them. That is the whole move.",
          "It pays off because differentiation turns into multiplication. A hard partial differential equation becomes an easy algebra problem on the transform side. You solve it there and come back.",
          "Then the hard part. You wrote down a series — does it converge? To what? Everywhere, or only on average? Riemann built his integral for this. Cantor built set theory chasing sets where a trigonometric series fails. Lebesgue built his integral because Riemann's was too weak here. Modern analysis exists because Fourier series would not behave.",
          "So convergence is the content, not the fine print. Pointwise is not uniform. A continuous function can have a series that diverges at a point. A jump makes the partial sums overshoot by a fixed percentage forever. None of that is a mistake in your work — it is the subject.",
          "You also get your first real feel for orthogonality and completeness. That is Hilbert space with the abstraction still hidden. Later it will not be hidden.",
        ],
        material: [
          {
            text: "Folland, Fourier Analysis and Its Applications",
            note: "The applications side — Sturm–Liouville, Green's functions. Closest to the syllabus.",
          },
          {
            text: "Stein & Shakarchi, Fourier Analysis: An Introduction",
            note: "Harder and cleaner, treating convergence as the main event. For a research path.",
          },
        ],
        approach: [
          "Compute before you prove. Do many concrete series and transforms by hand until the integrals stop being the obstacle.",
          "Build your own table of transform pairs and which theorem needs which hypothesis. Do not copy a printed one.",
          "For every convergence theorem, find a function that fails its hypothesis and see what breaks. The counterexample teaches more than the proof.",
          "Star the problems that beat you and leave the star. Come back in two weeks, cold.",
        ],
        drills: [
          {
            cadence: "daily",
            text: "One transform from scratch, no table. Rotate: Fourier series, Fourier transform, Laplace. Write the function, compute it, and state where it converges and in what sense.",
          },
          {
            cadence: "weekly",
            text: "One boundary value problem solved fully by separation of variables or by transform, then checked: does it satisfy the equation, the boundary data, the initial data? Write the check out.",
          },
        ],
        proof: [
          "Fourier series for five functions you have never done — one smooth, one with a jump, one even, one odd, one only piecewise continuous — stating for each where it converges pointwise and where uniformly.",
          "Parseval verified for three new functions, then used on one of them to sum a numerical series you have not seen.",
          "Gibbs explained in your own words without formulas first, then with them: why it does not contradict pointwise convergence and why it does contradict uniform. Shown on two different discontinuous functions.",
          "Three new problems by Laplace transform — one with an impulse, one with a step forcing, one system of two equations — each inverted fully.",
          "Two new problems by Fourier methods on different domains, one finite interval and one whole line, saying honestly what you have and have not verified about convergence.",
        ],
      },
      {
        number: 19,
        title: "Reason correctly about what you cannot verify",
        course: "MTM3651 · İstatistik",
        trains: [
          "Probability is not arithmetic about dice. It is a language for statements you cannot check one at a time. A single coin flip proves nothing; a distribution says what a long run of them must look like.",
          "The frame is small: a sample space, events, a measure of size on those events. No measure theory yet, so it is finite or piecewise, and that is enough for everything here. It is also enough to see the shape of the general theory later — sums become integrals and the rest stays.",
          "Conditioning is where intuition dies. P(A given B) is not P(B given A). Rare disease, accurate test, positive result: the chance you are ill is still small, and almost everyone gets this wrong the first time. The base rate does the work, not the test.",
          "Independence is the second trap. Uncorrelated is not independent. Pairwise is not mutual. Two things can look unrelated and stop being so the moment you condition on a third. You cannot feel independence — you check it.",
          "Then statistics. An estimator is a random variable. A confidence interval is a statement about the procedure, not about the parameter. A p-value is not the probability the hypothesis is false. These are not pedantic corrections; they are the difference between using the tools and repeating words about them.",
        ],
        material: [
          {
            text: "Blitzstein & Hwang, Introduction to Probability (free PDF)",
            note: "Story proofs and hard conditioning problems. For probability that feels like mathematics.",
          },
          {
            text: "Wasserman, All of Statistics",
            note: "Terse, fast, proof-shaped. For the inference half done properly and quickly.",
          },
        ],
        approach: [
          "Draw the sample space before writing any formula. Most wrong answers are wrong before the arithmetic starts.",
          "For every named distribution, know the story that generates it. If you cannot say what experiment produces a Poisson, you do not know it.",
          "Simulate. When an answer feels wrong, run it a million times. Disagreement between your answer and the simulation is information.",
          "Star every problem where your first instinct was confidently wrong. That set is the real content of this step.",
        ],
        drills: [
          {
            cadence: "daily",
            text: "One conditioning problem on paper before anything else. Write both P(A given B) and P(B given A) out in numbers even when only one is asked, then say in one sentence which the question wanted and why.",
          },
          {
            cadence: "weekly",
            text: "One distribution from that week: derive its mean and variance from the definition with no lookup, then simulate ten thousand draws and write down the gap.",
          },
        ],
        proof: [
          "Three screening scenarios with different base rates and identical test accuracy: compute each posterior and explain in one sentence why the answers differ.",
          "Your own example of three events that are pairwise independent but not mutually independent, and your own example of two uncorrelated variables that are not independent. Both yours, not copied.",
          "Four problems whose intuitive answer is wrong, one of which you find yourself. For each, state the intuitive answer, the correct one, and the error — name the wrong step, not the right reasoning.",
          "The sampling distribution of the mean derived for two different underlying distributions, a confidence interval built from each, then a thousand simulated repetitions counting how often the interval covers the truth. Say what the count tells you and what it does not.",
          "A simple regression fitted to three datasets, one violating an assumption: which assumption, how you detected it, and what the fitted numbers now mean.",
        ],
      },
      {
        number: 20,
        title: "Prove things about proofs",
        course: "MTM3661 · Matematiksel Lojik",
        trains: [
          "Until now you used proof. Here you study it. A proof stops being an act and becomes an object: a finite string, built by fixed rules, that you can count, compare and reason about.",
          "You learn two languages at once. Syntax — symbols, formulas, derivations. Semantics — structures, assignments, truth. They are separate systems: one is combinatorics on strings, the other is mathematics about sets. Keeping them apart is the discipline of the step.",
          "Then you connect them. Soundness says derivable implies true. Completeness says true implies derivable. Neither is obvious, both are theorems, and together they say a mechanical symbol game exactly captures a semantic notion.",
          "Compactness falls out, and it is strange: infinite models from finite consistency, and the death of any hope of pinning down the natural numbers in first-order logic. A theory does not control its models as tightly as you assumed.",
          "At the end, Gödel. Arithmetic can talk about its own syntax, and once it can, it can write down a sentence saying it is not provable. You are not asked to master the proof. You are asked to know exactly which hypotheses do the work, and why true and provable cannot be the same word.",
        ],
        material: [
          {
            text: "Chiswell & Hodges, Mathematical Logic",
            note: "Natural deduction, slow build. For a first pass when formal syntax still feels alien.",
          },
          {
            text: "Enderton, A Mathematical Introduction to Logic",
            note: "Standard, terse, a mathematician's tone. For the conventional reference you keep.",
          },
        ],
        materialNote: "Free backup: the Open Logic Project (openlogicproject.org).",
        approach: [
          "Write derivations by hand, in full, with every rule named. Sketched derivations hide the errors you need to see.",
          "Keep syntax and semantics in two columns. Never let a truth value appear inside a derivation.",
          "When a metatheorem's proof loses you, find the induction. Almost all of them are induction on formula structure or derivation length. Name the base case out loud.",
          "Star every problem that beats you and leave it starred. Redo them cold at the end, book shut.",
        ],
        drills: [
          {
            cadence: "daily",
            text: "One formula or short argument, both jobs done on it: a full formal derivation, and a semantic argument — a truth table, or a structure making the premises true and the conclusion false. Ten minutes, a different formula each day.",
          },
          {
            cadence: "weekly",
            text: "Build one counterexample model. Pick a sentence or small set of sentences and construct an explicit structure — domain, every symbol interpreted — showing a non-consequence, an independence, or a theory with two non-isomorphic models. Written out completely, no hand-waving.",
          },
        ],
        proof: [
          "A full derivation of a first-order sentence you have not derived before, every rule cited — then the same sentence in a different proof system, and what each system makes easy and what it makes painful.",
          "Soundness proved yourself from scratch by induction on derivations, at least four rule cases in full, including a quantifier rule.",
          "The difference between ⊢ and ⊨ explained in your own words with no symbols, then three concrete situations separating them, including a sentence true in the standard model of arithmetic with no proof in PA.",
          "Compactness used three times on problems you have not seen: a non-standard model of arithmetic, a class of structures shown not to be first-order axiomatisable, and an infinite object obtained from finite data.",
          "Gödel's first incompleteness theorem stated precisely with every hypothesis listed, and for each hypothesis a theory that drops it and escapes the conclusion — then two sentences on what the theorem does not say.",
        ],
      },
      {
        number: 21,
        title: "Write a correct proof of a statement you have never seen",
        course: "MTM3721 · Soyut Matematik",
        trains: [
          "You can read a proof and agree with every line. That is not the same skill as writing one. Reading is checking; writing is searching. The first hands you a path and asks whether it holds. The second hands you nothing.",
          "Most people never notice the gap. They follow the lecture, follow the book, and feel fine. Then an exam gives a statement they have not seen and nothing comes — because nothing was ever trained. Following is passive and leaves no trace you can use later.",
          "Only the blank page tests production. If the statement is in front of you and the proof is not, that is the test. Anything else is easier and measures something else.",
          "The content itself is standard: logic and quantifiers, sets, the proof methods, relations and equivalence, functions, cardinality, and a first look at structure. The content is not hard. The production is.",
          "Expect to get stuck and expect it to feel like failure. It is not. Being stuck is what proving looks like from the inside — the textbook author was stuck too, they just deleted that part. The job is to stay there longer than is comfortable and write down what you tried.",
        ],
        material: [
          {
            text: "Hammack, Book of Proof (free PDF)",
            note: "Many problems, a clean path from logic to cardinality, proofs shown being built.",
          },
          {
            text: "Velleman, How to Prove It",
            note: "The machinery: turning the logical form of a statement into the shape of its proof. Harder, stronger training.",
          },
        ],
        materialNote:
          "For the Turkish terms your exam uses — bağıntı, denklik sınıfı, örten, birebir — Çallıalp's Soyut Matematik is the standard local reference.",
        approach: [
          "Read the definitions and the statement, close the book, and try the proof before reading theirs. Ten minutes minimum, even if you get nowhere.",
          "Write every proof in full sentences, as if for a reader. Symbols alone hide the gaps from you.",
          "Under each finished proof, write one line: what made it work. Not the steps — the idea. That line is what transfers.",
          "Star every problem you failed to produce cold. Keep the starred list on one page; it is the only page that matters.",
        ],
        drills: [
          {
            cadence: "daily",
            text: "One statement, cold, twenty minutes, timer on. From a section you have read but a problem you have not seen. Nothing open. Write whatever you get, even a dead end, then one sentence on where you stuck and why.",
          },
          {
            cadence: "weekly",
            text: "Three starred problems from earlier weeks, proved again from the statement alone with no notes. A star only clears when you produce it cold.",
          },
        ],
        proof: [
          "Five unseen statements about relations and functions — mixing equivalence relations, partitions, injectivity, surjectivity and composition — proved or disproved cold, no hints and no worked analogue. At least four correct and fully written.",
          "Three proofs you produced at least a week earlier, reconstructed in full from the statement alone with nothing open. All three correct.",
          "Four cardinality statements you have not worked: one countability argument, one uncountability argument, one bijection you construct, and one where you must first decide what the cardinality is.",
          "Six statements given their method before the proof — two contrapositive, two contradiction, two induction — with the choice stated first and then all six proved.",
          "Four proofs on a first algebraic structure using only its axioms: uniqueness of identity, uniqueness of inverse, a cancellation claim, and one substructure claim you have not seen. No concrete examples, axioms only.",
        ],
      },
      {
        number: 22,
        title: "Turn a picture into a proof, and a count into a bound",
        course: "MTM3671 · Çizge Kuramı ve Algoritmaları",
        trains: [
          "Graph theory has almost no prerequisites. You need a definition and an argument, and that is the whole entry fee. It is the first place in the degree where you can read a paper from this year and follow enough of it to see the question. That gap is small here, and closing it is a skill you practise on purpose.",
          "Combinatorics runs beside it in the same style. There is no big machinery to hide behind — no spectral theorem to invoke, no compactness to save you. You count one set two ways. You build an object showing the theorem is sharp. The proof is short and the idea is everything.",
          "You also learn what an algorithm proof looks like: not that the code runs, but that this greedy choice is safe, this invariant holds after each step, this terminates in this many steps. Correctness and bound, both proved rather than tested.",
          "The trap is picture-thinking. A drawing convinces you, then you write it down and there is nothing there. You will find out quickly which of your beliefs about graphs are proofs and which are drawings, and that sorting is the point of the step.",
          "The habit to leave with: when you meet a claim, first try to break it. Small cases, ugly cases, degenerate cases. A researcher's first move is a counterexample attempt, not a proof attempt.",
        ],
        material: [
          {
            text: "West, Introduction to Graph Theory",
            note: "Proof-first, exercise-heavy, careful statements. The standard choice.",
          },
          {
            text: "Diestel, Graph Theory",
            note: "Sharper and more modern, leading into research. For when you already like abstraction.",
          },
        ],
        materialNote:
          "For the combinatorics half, free and open-licensed: Keller & Trotter, Applied Combinatorics; or Bogart, Combinatorics Through Guided Discovery, where everything is a problem and you build the theory yourself.",
        approach: [
          "Read a statement, close the book, try to prove it. What you fail at is your real curriculum.",
          "Draw small. Test every claim on four, five and six vertices before believing it.",
          "For each algorithm, write the correctness proof and the bound in your own words. If you cannot state the invariant, you do not know the algorithm.",
          "Star every problem that beats you and date it. Come back after two weeks, cold.",
        ],
        drills: [
          {
            cadence: "daily",
            text: "One counting problem worked two ways. Same answer, two different arguments, both written out.",
          },
          {
            cadence: "weekly",
            text: "One theorem from that week: state it, then find the extremal example showing it cannot be improved, and write down which hypothesis each example kills.",
          },
        ],
        proof: [
          "Three graph parameters you have not worked with: for each, build a family where it grows without bound and another where it stays fixed, and explain what forces each.",
          "Your own counterexample to four plausible-sounding claims you write yourself — on colouring, matching, planarity and Hamiltonicity — each one you actually believed before testing.",
          "Upper and lower bounds on the chromatic number for three graph families you have not seen solved, with both directions proved. A bound, not a computation.",
          "Correctness and a running-time bound proved for three algorithms you have not previously proved — one greedy, one augmenting, one shortest-path — with the invariant stated explicitly in each.",
          "A bijective proof, an inclusion–exclusion proof and a generating-function proof of three distinct identities you did not meet in class, saying why the method fits each.",
        ],
      },
      {
        number: 23,
        title: "Read a problem's shadow",
        course: "MTM3691 · Lineer Programlama Teorisi",
        trains: [
          "You learn to solve linear programs and, more importantly, to read what the solution means. The simplex method is the mechanical part: you walk the vertices of a polyhedron until no neighbour improves. Everything you know about linear algebra is here — a basis is a choice of columns, a pivot is a change of basis, degeneracy is a rank problem in disguise.",
          "The deep idea is duality. Every linear program has a shadow problem. Where the first maximises, the shadow minimises; where the first has constraints, the shadow has variables. Neither knows about the other, and at the optimum their values are equal.",
          "Complementary slackness tells you where they touch. A constraint with slack forces its dual price to zero; a positive dual price forces its constraint tight. So the dual variables are prices — what one more unit of a resource is worth. That is not a metaphor added later. It falls out of the algebra.",
          "Convexity is why any of it works. The feasible set is an intersection of half-spaces, so it is convex, and a linear objective on a convex set attains its optimum on a face — which is why searching vertices is enough. Farkas' lemma is the separating hyperplane theorem for cones, and strong duality is Farkas in different clothes.",
          "Then integrality breaks it. Force the variables to be integers and the polyhedron is no longer the right object. You get branch and bound, cutting planes, and the question of when a relaxation already has integer vertices.",
        ],
        material: [
          {
            text: "Bertsimas & Tsitsiklis, Introduction to Linear Optimization",
            note: "Theory clean and general — polyhedra, duality, complexity. The right choice for a research path.",
          },
          {
            text: "Vanderbei, Linear Programming: Foundations and Extensions",
            note: "For computing: careful simplex, interior point methods, real examples. Free from the author.",
          },
        ],
        approach: [
          "Do not read a simplex proof before running simplex by hand ten times. The tableau must be boring before the theory means anything.",
          "Write the dual of every primal you meet, even when nobody asked. One minute, and it builds the reflex.",
          "After each solved problem, say in one sentence what the dual variables mean in that problem's units. If you cannot, you did not understand it.",
          "Star every problem you tried and lost. Come back at the end of the step and do them cold.",
        ],
        drills: [
          {
            cadence: "daily",
            text: "One small linear program by hand. Solve it by simplex, write its dual, solve the dual, then check that the optimal values match and that complementary slackness holds pair by pair.",
          },
          {
            cadence: "weekly",
            text: "One real problem modelled by you from words to constraints and solved with software, then half a page on what each dual price says about that situation and what changes if you relax one constraint by one unit.",
          },
        ],
        proof: [
          "Five programs you have not seen, each with a different pathology — degenerate, unbounded, infeasible, multiple optima, and one needing a two-phase start — saying for each how the tableau told you which case you were in.",
          "Three problems from different areas — one network flow, one game-theoretic, one resource allocation — dualised, with what the dual is asking and what its variables mean explained in plain sentences.",
          "Strong duality proved from Farkas' lemma, then complementary slackness proved from strong duality. Both written with no book open.",
          "Three statements proved without running simplex: that a nonempty polytope's optimum is attained at an extreme point, that the dual of the dual is the primal, and that a totally unimodular matrix with integer right-hand side gives integer vertices.",
          "Three integer programs by branch and bound by hand, each relaxation bound compared to the integer optimum, plus one problem where the relaxation is exact and why.",
        ],
      },

      // ---- The Reach · 24–30 -------------------------------------------
      { number: 24, title: "Groups" },
      { number: 25, title: "Rings and fields" },
      { number: 26, title: "Metric and topological spaces" },
      { number: 27, title: "Complex analysis, properly" },
      { number: 28, title: "Measure theory and Lebesgue integration" },
      { number: 29, title: "Galois theory" },
      { number: 30, title: "Functional analysis" },

      // ---- The Turn · 31–34 --------------------------------------------
      { number: 31, title: "Induction beyond the textbook pattern" },
      { number: 32, title: "Attack an unseen statement cold" },
      { number: 33, title: "Write a proof another person can read" },
      { number: 34, title: "Re-prove, book closed, everything you only followed" },

      // ---- The Depth · 35–41 -------------------------------------------
      { number: 35, title: "Algebraic topology" },
      { number: 36, title: "Manifolds and differential geometry" },
      { number: 37, title: "Commutative algebra" },
      { number: 38, title: "Representation theory" },
      { number: 39, title: "Algebraic geometry, first pass" },
      { number: 40, title: "PDE theory" },
      { number: 41, title: "Category theory as a working language" },

      // ---- The Room · 42–46 --------------------------------------------
      { number: 42, title: "Read a research paper unaided" },
      { number: 43, title: "Reproduce a paper's central proof" },
      { number: 44, title: "Give a seminar on someone else's work" },
      { number: 45, title: "State an open question precisely" },
      { number: 46, title: "Choose a field and command its machinery" },

      // ---- The Mark · 47–50 --------------------------------------------
      { number: 47, title: "Sustained attack — a problem lasting months" },
      { number: 48, title: "A small original result" },
      { number: 49, title: "A paper published after refereeing" },
      { number: 50, title: "Settle a problem the field agreed was hard" },
    ],
  },
];

/** Steps written out in full. The rest are titles: the road, not the plan. */
export const authoredSteps = (goal) => goal.steps.filter((s) => s.trains !== undefined);

/** The group a step belongs to, by its number. */
export const groupOf = (goal, number) =>
  goal.groups.find((g) => number >= g.from && number <= g.to) ?? null;

export default GOALS;
