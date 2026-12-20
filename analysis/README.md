# Analysis scripts

All scripts work on files downloaded from the console's **Exports** page. They
are versioned with the repository, so a result can always be traced to the
exact definitions that produced it.

| Script | What it does |
|---|---|
| `indicators.py` | Request shares, attempt-first rate, copying index and log counts per student. Output loads back on the **Indicators** page. Change `SCRIPT_VERSION` whenever a definition changes. Standard library only. |
| `export_spss_mplus.R` | Turns the analysis file into SPSS (`.sav`) and Mplus (`.dat` + names) files. |
| `test_indicators.py` | Tests for the indicator definitions: `python3 -m unittest discover analysis`. |

```bash
python3 analysis/indicators.py ~/Downloads/study-exports --out indicators.csv
Rscript analysis/export_spss_mplus.R ~/Downloads/study-exports/analysis_2027-03-01_....csv
```
