---- MODULE RhythmBox ----
EXTENDS Integers, Sequences, FiniteSets, TLC

CONSTANT Style

Voices == {"RD", "OH", "CH", "SN", "BD"}
UpperVoices == {"RD", "OH", "CH", "SN"}
CymbalVoices == {"RD", "OH", "CH"}

StepCount(st) == IF st \in {"8beat", "16beat"} THEN 16 ELSE 12

HasCymbal(h) == (h \cap CymbalVoices) # {}

ValidPhysical(h) ==
    Cardinality(h \cap UpperVoices) <= 2 /\ ~({"OH", "CH"} \subseteq h)

CanPlayKick(seq, h) ==
    ~("BD" \in h /\ Len(seq) >= 2 /\ "BD" \in seq[Len(seq)] /\ "BD" \in seq[Len(seq) - 1])

\* Step 6 of "six_eight" requires "BD", so steps 4 and 5 cannot both play "BD".
AvoidsForcedKickDeadlock(st, s, seq, h) ==
    ~(st = "six_eight" /\ s = 5 /\ "BD" \in h /\ Len(seq) >= 1 /\ "BD" \in seq[Len(seq)])

StyleStepAllowed(st, s, h) ==
    IF st \in {"8beat", "16beat"} THEN
        /\ (s = 0 => "BD" \in h)
        /\ (s \in {4, 12} => "SN" \in h)
        /\ ((s % 2 = 0) => HasCymbal(h))
    ELSE IF st = "six_eight" THEN
        /\ (s \in {0, 6} => "BD" \in h)
        /\ (s \in {3, 9} => "SN" \in h)
        /\ HasCymbal(h)
    ELSE IF st = "swing" THEN
        /\ (s = 0 => "BD" \in h)
        /\ (s \in {3, 9} => ("SN" \in h \/ "CH" \in h))
        /\ (s \in {0, 3, 5, 6, 9, 11} => HasCymbal(h))
    ELSE FALSE

CandidateHits(st, s, seq) ==
    { h \in SUBSET Voices :
        ValidPhysical(h)
        /\ CanPlayKick(seq, h)
        /\ AvoidsForcedKickDeadlock(st, s, seq, h)
        /\ StyleStepAllowed(st, s, h) }

CountVoice(seq, v) ==
    Cardinality({ i \in 1..Len(seq) : v \in seq[i] })

\* Step s (0-indexed) lives at seq[s + 1] (1-indexed), so odd 16th steps satisfy (i - 1) % 2 = 1.
CountOddActive(seq) ==
    Cardinality({ i \in 1..Len(seq) : ((i - 1) % 2 = 1) /\ seq[i] # {} })

(* --algorithm RhythmBox
variables
    step = 0,
    pattern = << >>;

begin
Loop:
    while step < StepCount(Style) do
        with hits \in CandidateHits(Style, step, pattern) do
            pattern := Append(pattern, hits);
            step := step + 1;
        end with;
    end while;
end algorithm; *)
\* BEGIN TRANSLATION
VARIABLES step, pattern, pc

vars == << step, pattern, pc >>

Init == (* Global variables *)
        /\ step = 0
        /\ pattern = << >>
        /\ pc = "Loop"

Loop == /\ pc = "Loop"
        /\ IF step < StepCount(Style)
              THEN /\ \E hits \in CandidateHits(Style, step, pattern):
                        /\ pattern' = Append(pattern, hits)
                        /\ step' = step + 1
                   /\ pc' = "Loop"
              ELSE /\ pc' = "Done"
                   /\ UNCHANGED << step, pattern >>

(* Allow infinite stuttering to prevent deadlock on termination. *)
Terminating == pc = "Done" /\ UNCHANGED vars

Next == Loop
           \/ Terminating

Spec == Init /\ [][Next]_vars

Termination == <>(pc = "Done")

\* END TRANSLATION

StyleGoal(st, seq) ==
    IF st = "8beat" THEN
        /\ CountVoice(seq, "BD") >= 3
        /\ CountVoice(seq, "SN") >= 2
    ELSE IF st = "16beat" THEN
        /\ CountVoice(seq, "BD") >= 3
        /\ CountVoice(seq, "SN") >= 3
        /\ CountOddActive(seq) >= 4
    ELSE IF st = "six_eight" THEN
        /\ CountVoice(seq, "BD") >= 3
        /\ CountVoice(seq, "SN") >= 2
    ELSE IF st = "swing" THEN
        /\ CountVoice(seq, "BD") >= 2
        /\ CountVoice(seq, "SN") >= 2
    ELSE FALSE

Solved ==
    /\ step = StepCount(Style)
    /\ StyleGoal(Style, pattern)

NotSolved == ~Solved

====
