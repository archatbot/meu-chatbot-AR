const qrcode = require('qrcode-terminal');
const { Client, LocalAuth } = require('whatsapp-web.js');

const client = new Client({
    authStrategy: new LocalAuth()
});

client.on('qr', qr => {
    qrcode.generate(qr, { small: true });
});

client.on('ready', () => {
    console.log('WhatsApp conectado.✅');
});

client.initialize();

// =========================================================
// 1. DADOS E CONSTANTES DO ROBÔ
// =========================================================

let userState = {};
let firstContact = {};
let selectedService = {};
let inactivityTimers = {};

const INACTIVITY_TIMEOUT = 3 * 60 * 1000; // 3 minutos

const paymentMethods = `
Aceitamos as seguintes formas de pagamento:
💰 Pix;
💳 Cartão de Crédito e Débito;
📄 Boleto Bancário.
`;

const evaluationBonus = `
Bônus Especial de Avaliação:

Ao iniciar seu tratamento com um pacote de 2 ou mais sessões, o valor pago pela sua avaliação será **revertido em desconto** no valor total. É a nossa forma de incentivar o cuidado contínuo! ✨
`;

const servicesData = {
    '1': {
        name: 'Avaliação/Reavaliação',
        price: 'R$ 100,00',
        duration: '1 hora',
        benefits: `A avaliação: é o seu primeiro passo para uma jornada de transformação da pele. Nela, a Dra. Andreza Roana analisa suas necessidades únicas e elabora um plano de tratamento totalmente personalizado para você conquistar o resultado que deseja.

A reavaliação: é fundamental para otimizar os seus resultados. Nela, a Dra. Andreza Roana analisa a evolução do seu tratamento, a resposta da sua pele e realiza os ajustes necessários para garantir o seu sucesso.`
    },
    '2': {
        name: 'Limpeza de Pele',
        price: 'R$ 250,00',
        duration: '1 hora e 30 minutos',
        benefits: 'A Limpeza de Pele: promove a remoção de cravos e impurezas, desobstrui os poros, melhora a oleosidade e previne o surgimento de acne. O resultado é uma pele mais saudável, macia e luminosa, pronta para absorver os próximos tratamentos.',
        treatment_duration: `Para manter a pele sempre saudável e com brilho natural, a limpeza de pele é um tratamento que deve ser contínuo. A frequência ideal varia de acordo com cada tipo de pele, garantindo um cuidado personalizado:

* Peles oleosas e com tendência à acne: É recomendado realizar o tratamento a cada 30 dias. Isso é fundamental para controlar o excesso de oleosidade e evitar o entupimento dos poros.
* Peles normais, secas ou mistas: O período ideal é de a cada 45 dias (ou até 60 dias). Como não produzem tanta oleosidade, esse intervalo maior é necessário para a renovação celular e para não agredir a barreira de proteção natural da pele.`
    },
    '3': {
        name: 'Eletroterapia',
        price: 'R$ 150,00',
        duration: '30 minutos',
        benefits: 'Estimula a produção de colágeno e elastina, melhora a circulação sanguínea, tonifica a pele e acelera a cicatrização. É um tratamento versátil para diversas necessidades e um excelente complemento para outros procedimentos.',
        treatment_duration: 'O tratamento é feito em ciclos com várias sessões. A duração e frequência serão definidas na sua avaliação, de acordo com o seu objetivo e necessidades. Geralmente, são indicadas entre 5 a 10 sessões para que você comece a perceber os primeiros resultados, mas o número exato pode variar dependendo do seu caso e do tipo de terapia utilizada.',
        available_options: `
* Correntes Elétricas:
    - HighForce;
    - Corrente Russa;
    - Corrente Galvânica;
    - Corrente Microgalvânica;
    - Corrente MENS (Microcorrente);

* Outras Terapias:
    - Vacuoterapia;
    - Peeling Ultrassônico;
    - Alta Frequência;
    - Fototerapia com LED (vermelho ou azul).`
    },
    '4': {
        name: 'Peeling Químico',
        price: 'a partir de ' + 'R$ 200,00',
        duration: '45 minutos',
        benefits: 'O Peeling Químico ajuda a clarear manchas, atenuar rugas finas, tratar a acne e melhorar a textura geral da pele. Ele promove uma renovação celular profunda, deixando a pele com aspecto mais jovem e uniforme.',
        treatment_duration: `O tratamento é feito em ciclos com algumas sessões. A duração e a frequência ideais serão definidas na sua avaliação, de acordo com seus objetivos e necessidades. Geralmente, indicamos de 3 a 5 sessões para que você comece a perceber os primeiros resultados, mas o número exato pode variar dependendo do seu caso e do tipo de peeling utilizado.
        
É importante saber que o resultado obtido é duradouro e progressivo, e para mantê-lo, sessões de manutenção devem ser realizadas após o término do tratamento.`
    },
    '5': {
        name: 'PEIM',
        price: 'R$ 350,00',
        duration: '1 hora',
        benefits: 'O PEIM trata os pequenos vasinhos (microvasos) indesejados nas pernas. O resultado é uma pele mais uniforme, com a diminuição visível dos vasinhos, melhorando a aparência e a autoestima.',
        treatment_duration: 'O tratamento é feito em ciclos com algumas sessões. A duração e a frequência ideais serão definidas na sua avaliação. Geralmente são recomendadas no mínimo de 3 a 5 sessões para obter o resultado desejado, mas o número exato pode variar conforme a resposta do seu corpo. é importante destacar que os vasinhos tratados não voltam mais, mas podem sugir outros vasinhos, a depender da sua resposta celular e estes também deverão ser tratados em sessão de manutenção.'
    }
};

// =========================================================
// 2. FUNÇÕES DE APOIO
// =========================================================

const simulateTypingAndDelay = async (msg) => {
    const chat = await msg.getChat();
    await chat.sendStateTyping();
    await new Promise(resolve => setTimeout(resolve, 1500));
};

const isWithinBusinessHours = () => {
    const now = new Date();
    const day = now.getDay();
    const hour = now.getHours();
    
    // De segunda a sábado (1 a 6) e das 8h às 18h
    if (day >= 1 && day <= 6) {
        if (hour >= 8 && hour < 18) {
            return true;
        }
    }
    return false;
};

const resetInactivityTimer = (chatId) => {
    if (inactivityTimers[chatId]) {
        clearTimeout(inactivityTimers[chatId]);
        delete inactivityTimers[chatId];
    }
};

const setInactivityTimer = (msg) => {
    const chatId = msg.from;
    resetInactivityTimer(chatId);
    
    inactivityTimers[chatId] = setTimeout(async () => {
        const inactiveMessage = `Olá! Parece que você não respondeu. 😕 Se precisar de ajuda, digite *Menu* ou escolha uma das opções acima para continuar. Estamos aqui para te ajudar! 😉`;
        await simulateTypingAndDelay(msg);
        await client.sendMessage(chatId, inactiveMessage);
        
        // Limpa o timer após o envio da mensagem
        delete inactivityTimers[chatId];
    }, INACTIVITY_TIMEOUT);
};

// =========================================================
// 3. FUNÇÕES DE TRATAMENTO DE MENSAGENS POR ESTADO
// =========================================================

const handleMainMenu = async (msg) => {
    switch (msg.body.toLowerCase().trim()) {
        case '1':
            await simulateTypingAndDelay(msg);
            const appointmentLink = 'https://sistema.heon.com.br/auto-agendamento?especialista=draandrezaroana_539544';
            const appointmentMessage = `Para agendar a sua avaliação e dar o primeiro passo na sua jornada de transformação, acesse o link abaixo. Estamos ansiosos para te receber! ✨\n\n${appointmentLink}`;
            await client.sendMessage(msg.from, appointmentMessage);
            break;
        case '2':
            await sendServicesListMenu(msg);
            break;
        case '3':
            await simulateTypingAndDelay(msg);
            let doubtsMessage;
            if (isWithinBusinessHours()) {
                doubtsMessage = `Obrigado por utilizar nosso atendimento automático! 👋
                
A partir de agora, a Dra. Andreza Roana assumirá a conversa e responderá sua dúvida em breve. 😉
Por favor, escreva sua dúvida agora.
Para voltar ao menu principal, digite Menu. 🏠`;
            } else {
                doubtsMessage = `Obrigado por utilizar nosso atendimento automático! 👋
                
Nosso horário de funcionamento é de segunda a sábado, das 8h às 18h. ⏰

Como você está entrando em contato fora do nosso horário, a Dra. Andreza Roana responderá sua dúvida no próximo dia útil. 😊

Por favor, escreva sua dúvida agora.
Para voltar ao menu principal, digite Menu. 🏠`;
            }
            userState[msg.from] = 'human_handover';
            await client.sendMessage(msg.from, doubtsMessage);
            break;
        default:
            await simulateTypingAndDelay(msg);
            await client.sendMessage(msg.from, 'Desculpe, não entendi sua opção. 😕 Por favor, escolha uma das opções do menu ou digite sua dúvida.');
            break;
    }
};

const handleServicesList = async (msg) => {
    const serviceNumber = msg.body.toLowerCase().trim();
    const service = servicesData[serviceNumber];
    
    if (service) {
        selectedService[msg.from] = service.name;
        await sendServiceDetailsMenu(msg);
    } else {
        await simulateTypingAndDelay(msg);
        await client.sendMessage(msg.from, 'Opção inválida. ❌ Digite o número correspondente ao serviço que deseja saber mais. 🔍');
    }
};

const handleServiceDetails = async (msg) => {
    const userMessage = msg.body.toLowerCase().trim();
    const currentState = userState[msg.from];
    const userOption = parseInt(userMessage);

    if (isNaN(userOption) || (userOption < 1 || userOption > 5)) {
        await simulateTypingAndDelay(msg);
        await client.sendMessage(msg.from, 'Opção inválida. ❌ Digite o número correspondente à informação que deseja ou Voltar para o menu anterior.');
        return;
    }

    const serviceName = currentState.serviceName;
    const serviceInfo = servicesData[Object.keys(servicesData).find(key => servicesData[key].name === serviceName)];

    if (!serviceInfo) {
        await simulateTypingAndDelay(msg);
        await client.sendMessage(msg.from, 'Desculpe, não encontrei as informações deste serviço. 😔 Por favor, volte ao menu principal. 🏠');
        return;
    }
    
    switch (userOption) {
        case 1: // Valor
            await simulateTypingAndDelay(msg);
            let priceMessage;

            switch (serviceName) {
                case 'Avaliação/Reavaliação':
                    priceMessage = `O investimento na sua avaliação e no desenvolvimento do seu plano de tratamento é de ${serviceInfo.price}. 💰\n${paymentMethods}\n\n${evaluationBonus}`;
                    break;
                case 'Limpeza de Pele':
                    priceMessage = `O investimento na **saúde e no brilho** da sua pele é de ${serviceInfo.price}. 💰\n${paymentMethods}`;
                    break;
                case 'Eletroterapia':
                    priceMessage = `O investimento em tecnologia de ponta para **tonificar e revitalizar** sua pele é de ${serviceInfo.price}. 💰\n${paymentMethods}`;
                    break;
                case 'Peeling Químico':
                    priceMessage = `O investimento para uma profunda **renovação e uniformidade** da sua pele é de ${serviceInfo.price}. 💰\n${paymentMethods}`;
                    break;
                case 'PEIM':
                    priceMessage = `O investimento para **se libertar dos vasinhos** e recuperar a beleza de suas pernas é de ${serviceInfo.price}. 💰\n${paymentMethods}`;
                    break;
                default:
                    priceMessage = `O investimento para ${serviceName} é de ${serviceInfo.price}. 💰\n${paymentMethods}`;
            }

            await client.sendMessage(msg.from, priceMessage);
            break;
        case 2: // Benefícios
            await simulateTypingAndDelay(msg);
            await client.sendMessage(msg.from, `Os principais benefícios do(a) ${serviceName} são: ${serviceInfo.benefits} ⭐`);
            break;
        default:
            // Lógica dinâmica para as opções 3, 4 e 5
            const optionKey = currentState.options[userOption];
            if (optionKey && serviceInfo.hasOwnProperty(optionKey)) {
                await simulateTypingAndDelay(msg);
                let messageToSend = '';
                if (optionKey === 'duration') {
                    messageToSend = `O tempo de consulta para ${serviceName} é de ${serviceInfo[optionKey]}. ⏰`;
                } else if (optionKey === 'treatment_duration') {
                    messageToSend = `A duração do tratamento de ${serviceName} é de ${serviceInfo[optionKey]}. 🗓️`;
                } else if (optionKey === 'available_options') {
                    messageToSend = `Os aparelhos e recursos de ${serviceName} disponíveis são: ⚙️\n${serviceInfo[optionKey]}`;
                }
                await client.sendMessage(msg.from, messageToSend);
            } else {
                await simulateTypingAndDelay(msg);
                await client.sendMessage(msg.from, 'Opção inválida. ❌ Por favor, digite o número correspondente à informação que deseja ou Voltar para o menu anterior.');
            }
            break;
    }
};

// =========================================================
// 4. FUNÇÕES DE GERAÇÃO DE MENU
// =========================================================

const sendMainMenu = async (msg) => {
    resetInactivityTimer(msg.from);
    let welcomeMessage;
    const contact = await msg.getContact();
    const name = contact.pushname;

    if (!firstContact[msg.from]) {
        const introMessage = `Olá! Meu nome é AR-Bot e estou aqui para te ajudar. 😊`;
        welcomeMessage = `Seja muito bem-vinda(o), ${name.split(" ")[0]}! 👋

Ficamos felizes com seu contato! 😊

Como posso te guiar para a sua melhor versão?

1️⃣ Agendar a sua avaliação;
2️⃣ Descobrir nossos tratamentos;
3️⃣ Tirar uma dúvida.

A qualquer momento, digite Menu para voltar aqui. 🏠`;

        await simulateTypingAndDelay(msg);
        await client.sendMessage(msg.from, introMessage);
        await simulateTypingAndDelay(msg);
        await client.sendMessage(msg.from, welcomeMessage);
        firstContact[msg.from] = true;
    } else {
        welcomeMessage = `Olá novamente! 👋

Como posso te ajudar hoje?

1️⃣ Agendar a sua avaliação;
2️⃣ Descobrir nossos tratamentos;
3️⃣ Tirar uma dúvida.

A qualquer momento, digite Menu para voltar aqui. 🏠`;

        await simulateTypingAndDelay(msg);
        await client.sendMessage(msg.from, welcomeMessage);
    }
    userState[msg.from] = 'main';
    setInactivityTimer(msg);
};

const sendServicesListMenu = async (msg) => {
    const servicesList = `Confira nossos serviços para realçar a sua beleza e bem-estar: ✨

1️⃣ Avaliação/Reavaliação;
2️⃣ Limpeza de Pele;
3️⃣ Eletroterapia;
4️⃣ Peeling Químico;
5️⃣ PEIM.

Para descobrir qual é o ideal para você, digite o número correspondente. 🔍 Para voltar ao menu principal, digite Menu. 🏠`;
    
    await simulateTypingAndDelay(msg);
    await client.sendMessage(msg.from, servicesList);
    userState[msg.from] = 'services_list';
    setInactivityTimer(msg);
};

const sendServiceDetailsMenu = async (msg) => {
    const service = selectedService[msg.from];
    const serviceInfo = servicesData[Object.keys(servicesData).find(key => servicesData[key].name === service)];

    let detailsMenu = `Você escolheu ${service}. ⭐

Para tomar a melhor decisão para a sua pele, digite o número correspondente:
    
1️⃣ Investimento. 💰
2️⃣ Benefícios. ⭐`;
    
    // Mapeamento das propriedades para os números do menu
    const optionsMap = {
        'duration': { num: 3, text: 'Tempo de consulta. ⏰' },
        'treatment_duration': { num: 4, text: 'Duração do tratamento. 🗓️' },
        'available_options': { num: 5, text: 'Quais estão disponíveis?. ✅' }
    };

    // Gera o menu dinamicamente e armazena a ordem das opções
    const userOptions = {};
    let currentOptionNum = 3;

    if (serviceInfo.hasOwnProperty('duration')) {
        detailsMenu += `\n${currentOptionNum}️⃣ ${optionsMap.duration.text}`;
        userOptions[currentOptionNum] = 'duration';
        currentOptionNum++;
    }

    if (serviceInfo.hasOwnProperty('treatment_duration')) {
        detailsMenu += `\n${currentOptionNum}️⃣ ${optionsMap.treatment_duration.text}`;
        userOptions[currentOptionNum] = 'treatment_duration';
        currentOptionNum++;
    }

    if (serviceInfo.hasOwnProperty('available_options')) {
        detailsMenu += `\n${currentOptionNum}️⃣ ${optionsMap.available_options.text}`;
        userOptions[currentOptionNum] = 'available_options';
        currentOptionNum++;
    }

    // Armazena as opções dinâmicas no estado do usuário
    userState[msg.from] = {
        state: 'service_details',
        options: userOptions,
        serviceName: serviceInfo.name
    };

    detailsMenu += `\n\nPara voltar, digite Voltar. ⬅️ Para o menu principal, digite Menu. 🏠`;

    await simulateTypingAndDelay(msg);
    await client.sendMessage(msg.from, detailsMenu);
    setInactivityTimer(msg);
};

const sendGoodbyeMessage = async (msg) => {
    resetInactivityTimer(msg.from);
    const goodbyeMessage = `Agradecemos o seu contato e esperamos te ver em breve para iniciarmos sua jornada de cuidados! ✨

Qualquer outra dúvida, estamos à disposição. 💬`;
    await simulateTypingAndDelay(msg);
    await client.sendMessage(msg.from, goodbyeMessage);
    userState[msg.from] = null;
    firstContact[msg.from] = null;
};

// =========================================================
// 5. ONDE TUDO COMEÇA: O MANIPULADOR DE MENSAGENS
// =========================================================

client.on('message', async msg => {
    const userMessage = msg.body.toLowerCase().trim();
    
    // Cancela o timer de inatividade quando qualquer mensagem é recebida
    resetInactivityTimer(msg.from);

    // Comandos de navegação global que funcionam em qualquer estado
    const welcomeKeywords = ['menu', 'oi', 'olá', 'ola', 'bom dia', 'boa tarde', 'boa noite'];

    if (welcomeKeywords.some(keyword => userMessage.includes(keyword)) && msg.from.endsWith('@c.us') && !firstContact[msg.from]) {
        await sendMainMenu(msg);
        return;
    }
    
    if (userMessage === 'menu') {
        // Reseta o estado do usuário para o menu principal
        userState[msg.from] = 'main';
        await sendMainMenu(msg);
        return;
    }

    if (userMessage === 'encerrar' || userMessage === 'sair') {
        await sendGoodbyeMessage(msg);
        return;
    }

    if (userMessage === 'voltar') {
        if (userState[msg.from] && userState[msg.from].state === 'service_details') {
            await sendServicesListMenu(msg);
            selectedService[msg.from] = null;
            return;
        } else {
            await sendMainMenu(msg);
            return;
        }
    }

    if (userState[msg.from] && userState[msg.from].state === 'human_handover') {
        return; // Sai da função sem responder para transferir para o atendimento humano
    }

    // Roteador de mensagens com base no estado do usuário
    if (!userState[msg.from] || userState[msg.from] === 'main') {
        await handleMainMenu(msg);
    } else if (userState[msg.from] === 'services_list') {
        await handleServicesList(msg);
    } else if (userState[msg.from] && userState[msg.from].state === 'service_details') {
        await handleServiceDetails(msg);
    } else {
        // Se o estado for desconhecido
        await client.sendMessage(msg.from, 'Desculpe, não consegui entender o que você está procurando. 😕 Por favor, digite "Menu" para recomeçar. 🏠');
    }
});