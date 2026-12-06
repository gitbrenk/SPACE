from dotenv import load_dotenv
import asyncio
from claude_agent_sdk import query, ClaudeAgentOptions

load_dotenv(override=True)

PROMPT = """
Make a vanilla HTML + JS + CSS website for a game of Space Invaders. Write the code to files in the current directory, including index.html, style.css, and script.js.
"""

TOOLS = ["READ", "WRITE", "Edit", "Bash", "Glob", "Grep", "AskUserQuestion"]

async def main():
    options = ClaudeAgentOptions(allowed_tools=TOOLS, model="claude-sonnet-5-5")
    async for message in query(prompt=PROMPT, options=options):
        print(message)

if __name__ == "__main__":
    asyncio.run(main())
