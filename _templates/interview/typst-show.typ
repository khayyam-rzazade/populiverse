// The facts of this interview, handed to the look above. The words between
// two dollar signs are filled in from the header of the interview.
#show: doc => pv-interview(
  kind: "$pv-kind$",
  kicker: [$pv-kicker$],
  title: [$title$],
  subtitle: [$subtitle$],
  running: [$title$],
  author: "$pv-person$",
$if(pv-date-y)$
  date: datetime(year: $pv-date-y$, month: $pv-date-m$, day: $pv-date-d$),
$endif$
  facts: (
$if(talk)$
    ("Guest", [*$pv-person$*$if(pv-person-line)$ \ $pv-person-line$$endif$]),
    ("Asked by", [Khayyam RZAZADE]),
$else$
    ("Interviewer", [*$pv-person$*$if(pv-person-line)$ \ $pv-person-line$$endif$]),
$if(pv-interviewee)$
    ("Interviewee", [$pv-interviewee$]),
$endif$
$if(pv-when-where)$
    ("When and where", [$pv-when-where$]),
$endif$
$if(pv-original-language)$
    ("Language", [English translation by the interviewer. The interview was held in $pv-original-language$.]),
$endif$
$if(pv-paper)$
    ("Done for", [$pv-paper$]),
$endif$
$endif$
$if(pv-date-long)$
    ("Published", [$pv-date-long$]),
$endif$
$if(pv-doi)$
    ("DOI", [#link("https://doi.org/$pv-doi$")[$pv-doi$]]),
$endif$
    ("Licence", [$pv-licence$]),
    ("Online", [#link("$pv-address$")[$pv-address$]]),
  ),
  doc,
)
