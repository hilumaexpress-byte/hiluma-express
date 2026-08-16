const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const cors = require('cors');
const { Pool } = require('pg');

const app = express();
const server = http.createServer(app);
const io = new Server(server, { cors: { origin: "*" } });

app.use(express.json());
app.use(cors());

// Conexão com o Supabase (Substitua abaixo pela sua Connection String do Supabase se precisar)
const pool = new Pool({
    connectionString: 'SUA_CONNECTION_STRING_DO_SUPABASE'
});

// Tabela de Preço por KM (Osasco, Barueri, Carapicuíba)
function calcularPrecoEntrega(distanciaKm, horarioPico, chovendo) {
    let valorBase = 8.00; // Taxa mínima até 3 KM

    if (distanciaKm > 3 && distanciaKm <= 8) {
        valorBase += (distanciaKm - 3) * 2.50;
    } else if (distanciaKm > 8 && distanciaKm <= 15) {
        valorBase = 12.00 + ((distanciaKm - 8) * 2.20);
    } else if (distanciaKm > 15) {
        valorBase = 18.00 + ((distanciaKm - 15) * 2.00);
    }

    let multiplicador = 1.0;
    if (horarioPico) multiplicador *= 1.20;
    if (chovendo) multiplicador *= 1.35;

    return parseFloat((valorBase * multiplicador).toFixed(2));
}

// Rota para criar entrega otimizada (Máx 4 paradas)
app.post('/api/rotas/criar', async (req, res) => {
    const { estabelecimento_id, paradas, distanciaTotalKm, horarioPico, chovendo, origem } = req.body;

    if (!paradas || paradas.length === 0 || paradas.length > 4) {
        return res.status(400).json({ error: 'Cada rota deve conter no máximo 4 paradas.' });
    }

    const valorTotal = calcularPrecoEntrega(distanciaTotalKm, horarioPico, chovendo);

    try {
        const query = `
            INSERT INTO rotas (estabelecimento_id, quantidade_paradas, origem_pedido, valor_total, status)
            VALUES ($1, $2, $3, $4, 'CRIADA') RETURNING *;
        `;
        const values = [estabelecimento_id, paradas.length, origem || 'PAINEL_PROPRIO', valorTotal];
        const novaRota = await pool.query(query, values);

        io.emit('nova_corrida_disponivel', novaRota.rows[0]);

        res.status(201).json({
            message: 'Rota gerada e salva no Supabase com sucesso!',
            rota: novaRota.rows[0]
        });
    } catch (err) {
        console.error(err);
        res.status(500).json({ error: 'Erro ao salvar rota no banco de dados.' });
    }
});

// WebSockets para Rastreamento e Chat
io.on('connection', (socket) => {
    socket.on('atualizar_gps', (data) => io.emit('rastreio_atualizado', data));
    socket.on('enviar_mensagem', (msg) => io.emit('receber_mensagem', msg));
});

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => {
    console.log(`Servidor rodando na porta ${PORT} | Conectado com sucesso!`);
});