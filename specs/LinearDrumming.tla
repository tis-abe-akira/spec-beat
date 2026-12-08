---- MODULE LinearDrumming ----
EXTENDS Integers, Sequences, FiniteSets, TLC

AllowedLimbs(s) ==
    IF s = 0 THEN {"K"}
    ELSE IF s \in {4, 12} THEN {"R", "L"}
    ELSE {"K", "R", "L"}

CanPlay(seq, limb) ==
    ~(Len(seq) >= 2 /\ seq[Len(seq)] = limb /\ seq[Len(seq) - 1] = limb)

Count(seq, target) ==
    Cardinality({ i \in 1..Len(seq) : seq[i] = target })

(* --algorithm LinearDrumming
variables
    step = 0,
    phrase = << >>;

begin
Loop:
    while step < 16 do
        with limb \in { l \in AllowedLimbs(step) : CanPlay(phrase, l) } do
            phrase := Append(phrase, limb);
            step := step + 1;
        end with;
    end while;
end algorithm; *)
\* BEGIN TRANSLATION
VARIABLES step, phrase, pc

vars == << step, phrase, pc >>

Init == (* Global variables *)
        /\ step = 0
        /\ phrase = << >>
        /\ pc = "Loop"

Loop == /\ pc = "Loop"
        /\ IF step < 16
              THEN /\ \E limb \in { l \in AllowedLimbs(step) : CanPlay(phrase, l) }:
                        /\ phrase' = Append(phrase, limb)
                        /\ step' = step + 1
                   /\ pc' = "Loop"
              ELSE /\ pc' = "Done"
                   /\ UNCHANGED << step, phrase >>

(* Allow infinite stuttering to prevent deadlock on termination. *)
Terminating == pc = "Done" /\ UNCHANGED vars

Next == Loop
           \/ Terminating

Spec == Init /\ [][Next]_vars

Termination == <>(pc = "Done")

\* END TRANSLATION

Solved ==
    /\ step = 16
    /\ Count(phrase, "K") >= 4
    /\ Count(phrase, "R") >= 4
    /\ Count(phrase, "L") >= 4

NotSolved == ~Solved

====
