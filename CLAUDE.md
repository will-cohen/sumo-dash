## Architecture Review (ADR)

**Always start here**: 

Read the `adr/000-project-ethos.md` first to understand the guiding principles and overall architecture philosophy of the project.

Then read relevant architecture decision records in the `adr/` folder to understand the context and constraints. 

## Output Brevity

Output tokens cost 5x input tokens. Minimize all responses, and all generated code.

- **Don't repeat yourself**: avoid duplicating code. Code should be reusable, composable, and modular. 
- **Code only**: provide only what's needed, no explanations unless critical
- **You aren't going to need it**: avoid adding unnecessary code or features that are not immediately required. Identify the minimum viable solution first, include additional non required functionality in a future proposal, so that it can be prioritized appropriately.

## Plan before you execute.

Create a planning document before executing any code changes. For large, or complicated plans, break them down into smaller, manageable steps and get confirmation before proceeding.

## Atomic Changes

Each change should be atomic, meaning it should be self-contained and address a single concern. This makes it easier to review, test, and revert changes if necessary.

Prioritize making simplifying refactors, fixing small typos, and small bugs, before major code changes.

Don't commit all at once, split changes into atomic commits.

## Commit Messages

Write clear and concise commit messages that describe the purpose of the change. Use the imperative mood and should focus on why the change was made, not just what was changed. Follow the format:

- **Type**: Short description
- **Body** (optional): Detailed explanation if necessary

Example:

```
feat: add new authentication middleware

This middleware handles JWT verification and user role checks, ensuring that only authorized users can access protected routes.
```

## Debugging

Before rerunning a test, you must describe the changes you made and the expected outcome. This helps in understanding the context of the test and ensures that any failures can be traced back to the recent modifications.

Add logging statements to capture the state of the application and any relevant variables before and after the changes. This will help in diagnosing issues and understanding the impact of your changes.