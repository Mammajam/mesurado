# Ask mode: development probe (2026-11-27)

Used to pick starting values for `app/config/ask.json`. **This is not the evaluation** and these numbers must not be
reported as accuracy:

- The 40 in-pack questions are the pack's rule-based sample questions, chosen because keyword search finds them.
- The 20 out-of-pack questions were made up by the developer, and the question handling was adjusted while looking at
  them. They must not be reused in the test split of the evaluation question set.
- "Answered" and "first quote from the right article" do not mean the quote answers the question.

Pack content hash 3387072ca405..., keyword search only. Run on a development computer.

## Sweep

```
threshold 0.6 sentence 0.5: answered 36/40, first quote from right article 35, out-of-pack answered 9/20
threshold 0.6 sentence 0.65: answered 36/40, first quote from right article 35, out-of-pack answered 9/20
threshold 0.6 sentence 0.8: answered 36/40, first quote from right article 35, out-of-pack answered 4/20
threshold 0.6 sentence 0.95: answered 36/40, first quote from right article 35, out-of-pack answered 3/20
threshold 0.7 sentence 0.5: answered 35/40, first quote from right article 34, out-of-pack answered 7/20
threshold 0.7 sentence 0.65: answered 35/40, first quote from right article 34, out-of-pack answered 7/20
threshold 0.7 sentence 0.8: answered 35/40, first quote from right article 34, out-of-pack answered 4/20
threshold 0.7 sentence 0.95: answered 35/40, first quote from right article 34, out-of-pack answered 3/20
threshold 0.8 sentence 0.5: answered 32/40, first quote from right article 31, out-of-pack answered 4/20
threshold 0.8 sentence 0.65: answered 32/40, first quote from right article 31, out-of-pack answered 4/20
threshold 0.8 sentence 0.8: answered 32/40, first quote from right article 31, out-of-pack answered 4/20
threshold 0.8 sentence 0.95: answered 32/40, first quote from right article 31, out-of-pack answered 3/20
threshold 0.9 sentence 0.5: answered 30/40, first quote from right article 29, out-of-pack answered 3/20
threshold 0.9 sentence 0.65: answered 30/40, first quote from right article 29, out-of-pack answered 3/20
threshold 0.9 sentence 0.8: answered 30/40, first quote from right article 29, out-of-pack answered 3/20
threshold 0.9 sentence 0.95: answered 30/40, first quote from right article 29, out-of-pack answered 3/20
threshold 0.99 sentence 0.5: answered 30/40, first quote from right article 29, out-of-pack answered 3/20
threshold 0.99 sentence 0.65: answered 30/40, first quote from right article 29, out-of-pack answered 3/20
threshold 0.99 sentence 0.8: answered 30/40, first quote from right article 29, out-of-pack answered 3/20
threshold 0.99 sentence 0.95: answered 30/40, first quote from right article 29, out-of-pack answered 3/20
```

Chosen: threshold 0.7, sentence 0.8.

## Out-of-pack questions that were wrongly answered at the chosen values

```
FALSE Who won the 2022 football World Cup? -> wp:Ivory_Coast#047 The men's national football team has played in the World Cup four times, in Germany 2006, South Africa 2010, B
FALSE What is the capital of France? -> wp:Abidjan#006 After the war, France competed with other harbors in the Gulf of Guinea, and due to increased foreign interest
FALSE Who is the president of the United States? -> wp:African_Union#034 In 2017, Donald Trump, President of the United States, issued an executive order to ban citizens from seven co
FALSE Who was Napoleon? -> wp:Dakar#003 However, Napoleon Bonaparte reinstated the slave trade in May 1802.
out-of-pack answered 4/20
```

Cause: the words of the question appear together in a passage that is about something else, and keyword matching cannot
tell the difference. Raising the thresholds further refuses more real questions and still answers some of these.
