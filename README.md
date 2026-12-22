# Zippy

Zippy is a peer to peer file sharing application built with Next.js, allowing users to share files quickly and efficiently. The application leverages WebRTC for real-time communication and socket.io for signaling, providing a seamless user experience.

## Features

- **P2P File Sharing**: Share files directly between users without the need for a central server.
- **Real-time Chat**: Communicate with peers while sharing files.
- **Responsive Design**: Works on various devices and screen sizes.
- **Easy to Use**: Intuitive interface for quick file sharing.

## Performance

Before and after Phase 1 (the transfer engine rewrite), measured with the same harness on the same machine: Apple M2, 8 GB RAM, macOS (Darwin 24.6.0). Before: Chrome 158, Zippy v0.1 (`51562fa`). After: Chrome 159 (`172a4cd`). Both are two headless browsers on one machine, paired through the real signaling server.

Speed, median MB/s:

| File | Before (v0.1) | After Phase 1 | Change |
|---|---|---|---|
| 10 MB | 6.1 | 12.5 | about 2× |
| 100 MB | 6.7 | 15.1 | about 2.3× |
| 500 MB | not measured | 16.1 | |

Receiver peak memory (extra RAM over idle, worst run):

| File | Before (v0.1) | After Phase 1 | Change |
|---|---|---|---|
| 1 GB | 1 379 MiB | 98 MiB | about 14× less |
| 4 GB | not measured | 163 MiB | |

- **Speed** is measured in save mode: the receiver writes the file to disk. v0.1 kept the file in memory, so its speed is not a like-for-like comparison.
- **Memory** is measured in hash mode: the receiver hashes the bytes and stores nothing, so the numbers show the transfer engine alone. Hash-mode speed is capped at about 10 MB/s by the test stub, so only its memory is compared.

Reproduce from `Client/` (needs Google Chrome; about 22 minutes on an M2):

```bash
BENCH_SAVE_MODE=save BENCH_SIZES=10,100,500 BENCH_RUNS=3 BENCH_LABEL=after-phase-1-save npm run bench
BENCH_SIZES=1024,4096 BENCH_RUNS=1 BENCH_LABEL=after-phase-1 npm run bench
```

Full tables, caveats and raw data: [docs/Benchmarks.md](docs/Benchmarks.md).

## Getting Started

To get started with z1ppie, follow these steps. For the whole local stack (client, server and TURN relay) in one step, run `docker compose up` from the repo root; settings are in [.env.example](.env.example).

### Prerequisites

Make sure you have the following installed:

- Node.js 22 or later (24 LTS recommended)
- npm (v6 or later) or Yarn

# Zippy-Client

### Installation

1. Clone the repository:

   ```bash
   git clone https://github.com/ShivaanjayNarula/Zippy.git
   cd client
   ```

2. Install the dependencies:

   ```bash
   npm install
   # or
   yarn install
   ```

3. Set up your environment variables. Create a `.env` file in the root directory and add your socket server URL:

   ```
   NEXT_PUBLIC_SOCKET_SERVER_URL=your_socket_server_url
   ```
   > You can use http://localhost:8000 as the socket server url for a local environment.

4. Run the development server:

   ```bash
   npm run dev
   # or
   yarn dev
   ```

5. Open [http://localhost:3000](http://localhost:3000) in your browser to see the application in action.

# Zippy-Server

### Installation

1. Clone the repository:
   ```bash
   git clone https://github.com/ShivaanjayNarula/zippy.git
   cd server
   ```

2. Install dependencies:
   ```bash
   npm install
   ```

3. Build and start the server:
   ```bash
   npm run build
   npm start
   ```

4. 5. Open [http://localhost:8000](http://localhost:8000) in your browser to see the application in action.

## Usage
  > Note that both the peers should be on the same network to communicate.
- Navigate to the home page and click on "Start sharing" to begin.
- Enter the peer's code (or token) to connect and start sharing files.
- Use the chat feature to communicate with your peers during the file transfer.

## Technologies Used

- **Next.js**: A React framework for building server-rendered applications.
- **WebRTC**: For real-time peer-to-peer communication.
- **Socket.io**: For signaling and real-time event handling.
- **React**: A JavaScript library for building user interfaces.
- **Tailwind CSS**: For styling the application.
- **Aceternity & Shadcn**: For beautiful components.

## Contributing

Contributions are welcome! If you have suggestions for improvements or new features, feel free to open an issue or submit a pull request.

1. Fork the repository.
2. Create a new branch (`git checkout -b feature/YourFeature`).
3. Make your changes and commit them (`git commit -m 'Add some feature'`).
4. Push to the branch (`git push origin feature/YourFeature`).
5. Open a pull request.
