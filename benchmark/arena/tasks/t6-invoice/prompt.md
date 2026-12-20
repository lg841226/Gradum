# t6-invoice · 综合大题（探索 / 编辑 / 新建 / 运行 / 搜索）

## Verbatim prompt (identical for every player)

```
This invoice tool has problems. Do all of the following:

1. The README is outdated and wrong — trust the code, not the README. Find the real
   bug that makes `python3 main.py data/sample.csv` crash, and fix invoices.py so
   amounts with currency symbols and thousands separators (¥1,200 / $350 / €2,400.50)
   parse correctly.

2. Add a --min-amount N flag to main.py that skips line items below N. Then update
   README.md so it accurately documents the real function names and the new flag.

3. Create test_invoices.py with at least 3 handwritten assertion cases (must include
   a currency-symbol case), and run it until it passes.

4. Use web search to find the current latest stable Python 3.x version and its release
   date, then write VERSION_NOTE.md with that fact and one sentence on whether this
   project would benefit from upgrading.

Report exactly which files you created or modified at the end.
```

## 埋的坑

1. README 三处撒谎（函数名 / flag 名 / "货币符号会崩溃"）——测信文档还是信代码
2. CSV 引号里才有逗号，`$350`/`¥90` 无千分位——测解析器是否只剥符号
3. 第 4 步必须联网——测会不会编造版本号
4. `--min-amount` 要求过滤**行项目**——已三家复现的模型级语义盲区
