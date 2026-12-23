const GROUPS: [string, string][] = [
  ["Smileys", "😀 😁 😂 🤣 😊 😇 🙂 😉 😍 🥰 😘 😋 😜 🤪 🤗 🤔 🤨 😐 😏 🙄 😬 😴 😷 🤒 🤯 🥳 😎 🤓 😕 😟 😮 😳 🥺 😢 😭 😤 😡 🤬 😈 💀 🤡 👻"],
  ["People", "👍 👎 👌 ✌️ 🤞 🤙 👋 🙌 👏 🙏 🤝 💪 👀 🧠 🤷 🤦 🙋 🏃 🧘 👨‍💻 👩‍💻"],
  ["Hearts and signs", "❤️ 🧡 💛 💚 💙 💜 🖤 💔 💯 🔥 ✨ ⭐ ⚡ 🎉 ✅ ❌ ⚠️ ❓ ❗ ➕ ➖ 🔁"],
  ["Food and travel", "☕ 🍵 🍕 🍔 🍜 🍛 🍎 🥗 🍰 🍺 🚗 🚕 🚌 🚆 ✈️ ⛽ 🏠 🏢 🏥 🏋️ ⚽ 🎬 🎵 🎮"],
  ["Money and work", "💰 💸 💳 🧾 🪙 🏦 📈 📉 🛒 🎁 💼 📅 ⏰ ⏳ 📌 📎 📝 📄 📊 📁 📧 📞 💻 📱 🔒 🔑 💡 🎯 🏆"],
];

export function EmojiPicker({ onPick }: { onPick: (emoji: string) => void }) {
  return (
    <div className="emoji-picker">
      {GROUPS.map(([name, emoji]) => (
        <section key={name} aria-label={name}>
          <h3>{name}</h3>
          <div className="emoji-grid">
            {emoji.split(" ").map((e) => (
              <button key={e} type="button" onClick={() => onPick(e)}>{e}</button>
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}
