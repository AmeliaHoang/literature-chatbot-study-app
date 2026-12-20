# Turn the analysis file from the console into SPSS (.sav) and Mplus (.dat + names) files.
# Usage:  Rscript analysis/export_spss_mplus.R analysis_YYYY-MM-DD_....csv
# Needs the 'haven' package for SPSS: install.packages("haven")

args <- commandArgs(trailingOnly = TRUE)
if (length(args) < 1) stop("Give the analysis CSV file as the first argument.")
infile <- args[1]
base <- sub("\\.csv$", "", infile)

d <- read.csv(infile, fileEncoding = "UTF-8-BOM", stringsAsFactors = FALSE, check.names = FALSE)

# SPSS: keeps text columns and variable names as they are.
if (requireNamespace("haven", quietly = TRUE)) {
  names(d) <- make.names(names(d), unique = TRUE)
  haven::write_sav(d, paste0(base, ".sav"))
  message("Wrote ", base, ".sav")
} else {
  message("Package 'haven' is not installed; skipping the SPSS file.")
}

# Mplus: numbers only, missing = -999, names of 8 characters or fewer are safest.
num <- d[, sapply(d, function(x) is.numeric(x) || is.logical(x)), drop = FALSE]
codes <- d$student_code
num <- cbind(id = seq_len(nrow(num)), num)
short <- make.unique(substr(gsub("[^A-Za-z0-9]", "", names(num)), 1, 8))
num[is.na(num)] <- -999
write.table(num, paste0(base, ".dat"), row.names = FALSE, col.names = FALSE, sep = "\t")
writeLines(c(
  paste0("! Generated from ", basename(infile)),
  "! Missing values are -999. 'id' is a row number; the id-to-code key is in the _ids.csv file.",
  paste0("NAMES = ", paste(short, collapse = " "), ";"),
  "MISSING = ALL (-999);",
  "",
  "! Original column names:",
  paste0("! ", short, " = ", names(num))
), paste0(base, "_mplus_names.inp"))
write.csv(data.frame(id = num$id, student_code = codes), paste0(base, "_ids.csv"), row.names = FALSE)
message("Wrote ", base, ".dat and ", base, "_mplus_names.inp")
