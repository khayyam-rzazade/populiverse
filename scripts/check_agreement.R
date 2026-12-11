# A check of the agreement scores of two-person screening (master plan,
# section 18, stage 2, batch 6, Part E, E6).
#
# The Workspace's server works out Cohen's kappa and Krippendorff's alpha for
# two screeners (server/src/agreement.js). This script works them out again
# with R's own package for agreement, irr, on the very cases the server's test
# uses (server/test/agreement-cases.csv), and says whether they match.
#
# How to run it, once, before the push. In the Terminal:
#
#   cd ~/populiverse && Rscript scripts/check_agreement.R
#
# The first time, it installs the package irr from CRAN, which takes a minute.
# At the end it prints "All match", or each case that differs.

if (!requireNamespace("irr", quietly = TRUE)) {
  install.packages("irr", repos = "https://cloud.r-project.org")
}
suppressMessages(library(irr))

cases <- read.csv("server/test/agreement-cases.csv", stringsAsFactors = FALSE,
                  colClasses = c("character", "character", "character", "character", "character"))

same <- function(a, b) {
  if (is.na(a) || is.nan(a)) return(is.na(b))
  if (is.na(b)) return(FALSE)
  abs(a - b) < 1e-6
}

problems <- 0
for (name in unique(cases$case)) {
  rows <- cases[cases$case == name, ]
  # The verdicts as numbers, the same numbers for both screeners
  levels <- sort(unique(c(rows$first, rows$second)))
  first <- match(rows$first, levels)
  second <- match(rows$second, levels)
  want_kappa <- suppressWarnings(as.numeric(rows$kappa[1]))
  want_alpha <- suppressWarnings(as.numeric(rows$alpha[1]))

  kappa <- suppressWarnings(tryCatch(kappa2(data.frame(first, second), weight = "unweighted")$value,
                                     error = function(e) NA))
  alpha <- suppressWarnings(tryCatch(kripp.alpha(rbind(first, second), method = "nominal")$value,
                                     error = function(e) NA))
  # With one verdict only, Krippendorff's alpha is 0 divided by 0 and has no
  # value. The server shows none, as it should; irr gives 1 by its own rule.
  if (length(levels) < 2) alpha <- NA

  if (!same(kappa, want_kappa)) {
    problems <- problems + 1
    cat(sprintf("%s: Cohen's kappa is %s in R, %s on the server\n", name, format(kappa, digits = 10), format(want_kappa, digits = 10)))
  }
  if (!same(alpha, want_alpha)) {
    problems <- problems + 1
    cat(sprintf("%s: Krippendorff's alpha is %s in R, %s on the server\n", name, format(alpha, digits = 10), format(want_alpha, digits = 10)))
  }
}

if (problems == 0) {
  cat(sprintf("All match: %d cases, Cohen's kappa and Krippendorff's alpha.\n", length(unique(cases$case))))
} else {
  cat(sprintf("%d differences. Please send this whole text to the chat.\n", problems))
}
