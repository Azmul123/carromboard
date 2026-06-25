# 🎯 Carrom Board Game

A fully responsive, modern **Carrom Board Game** built as a single-page web application. The game features realistic 2D physics, fluid visual aesthetics, local multiplayer support, and an advanced AI opponent with adjustable difficulty levels.

**🔗 Live Demo:** [https://carromboard.vercel.app/](https://carromboard.vercel.app/)

---

## 👤 Author
Developed by **Syed Azmul**

---

## ✨ Features

- **Realistic Physics & Gameplay**: Accurate simulations of momentum, friction decay, coin-to-coin collision, and pocket detection.
- **Two Game Modes**:
  - **👥 2 Players**: Local multiplayer on the same device with automatic alternating turns.
  - **🤖 Player vs Bot**: Play against a smart AI.
- **Three Bot Difficulties**:
  - **Easy**: A casual AI with high aiming jitter.
  - **Medium**: A balanced AI aiming to pocket adjacent coins.
  - **Hard**: Calculated angles, queen prioritization, and obstacle block checks.
- **Rules Integrated**:
  - Queen covering logic (pocketing a coin immediately after the queen).
  - Penalty / Foul systems (pocketing striker, board resets).
- **Premium Aesthetics**: Gold-accented modern dark mode user interface with smooth HTML5 Canvas rendering.
- **Fully Responsive**: Tailored layouts for Mobile, Tablet, and Desktop displays.

---

## 🛠️ How to Play

1. **Striker Placement**: Tap/click along the illuminated bottom baseline to position your striker.
2. **Aim**: Drag backward (away from the striker) to set your shot's trajectory and angle.
3. **Power**: The further you drag, the higher the shot power (indicated by the power bar).
4. **Shoot**: Release your touch/mouse click to strike.

---

## 🚀 How to Run Locally

Since the application is self-contained in a single HTML file with CSS and CDN React dependencies, you can run it instantly:

1. Clone this repository:
   ```bash
   git clone https://github.com/Azmul123/carromboard.git
   ```
2. Navigate to the project folder and open `index.html` directly in any web browser, or serve it using a lightweight local server:
   ```bash
   npx http-server
   ```
