import pandas as pd
df = pd.read_excel('C:/Users/sudhi/Downloads/LCA_Disclosure_Data_FY2026_Q1.xlsx', nrows=5)
print("Headers:", list(df.columns))
