"""Run once on your own computer to create TELEGRAM_SESSION."""

from getpass import getpass

from telethon.sessions import StringSession
from telethon.sync import TelegramClient

api_id = int(input("TELEGRAM_API_ID: "))
api_hash = getpass("TELEGRAM_API_HASH (hidden): ")

with TelegramClient(StringSession(), api_id, api_hash) as client:
    print("\nTELEGRAM_SESSION (keep it secret, it gives full access to your account):\n")
    print(client.session.save())
