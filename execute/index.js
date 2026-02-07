const yargs = require('yargs');
const ethers = require('ethers')
const EventSource = require('eventsource');
const PoolManager = require('./poolManager.js')
const BundleExecutor = require('./bundleExecutor.js')
const { FlashbotsBundleProvider} = require('@flashbots/ethers-provider-bundle')
const config = require('./utils/config.json')
require('dotenv').config();

async function main() {
    // Parse the command line argument for the network to use
    const argv = yargs(process.argv.slice(2))
    .usage('Usage: $0 [options]')
    .example('$0 -n network', 'Execute bundles on mainnet')
    .options({
        network: {
            alias: 'n',
            describe: 'The network (mainnet, goerli, sepolia) to use for',
            demandOption: true,
            type: 'string'
        },
    })

    .help()
    .argv;
    const provider = new ethers.providers.JsonRpcProvider(process.env.rpcUrl)
    const signer = new ethers.Wallet(process.env.privateKey, provider)
    const flashbotsBundleProvider = await FlashbotsBundleProvider.create(provider, signer)
    const poolManager = new PoolManager(provider, argv.network)

    console.log("Loaded wallet with address:", signer.address)
    console.log("rpcUrl:", process.env.rpcUrl)

    let MevShareNode, bundleExecutor;

    if (argv.network == 'mainnet') {
        MevShareNode = new EventSource(config.mainnetMevShareNode)
        bundleExecutor = new BundleExecutor(signer, flashbotsBundleProvider, process.env.executorContractAddress, config.mainnetBundleAPI, config.percentageToKeep)
        // console.log("Back Run Contract Address:", process.env.executorContractAddress)
    } else if (argv.network == 'goerli') {
        MevShareNode = new EventSource(config.goerliMevShareNode)
        bundleExecutor = new BundleExecutor(signer, flashbotsBundleProvider, process.env.executorContractAddress, config.goerliBundleAPI, config.percentageToKeep)
        // console.log("Back Run Contract Address:", process.env.executorContractAddress)
    } else if (argv.network == 'matic') {
        MevShareNode = new EventSource(config.maticMevShareNode)
        bundleExecutor = new BundleExecutor(signer, flashbotsBundleProvider, process.env.executorContractAddress, config.maticBundleAPI, config.percentageToKeep)
        // console.log("Back Run Contract Address:", process.env.executorContractAddress)
    } else if (argv.network == 'sepolia') {
        MevShareNode = new EventSource(config.sepoliaMevShareNode)
        bundleExecutor = new BundleExecutor(signer, flashbotsBundleProvider, process.env.executorContractAddress, config.sepoliaBundleAPI, config.percentageToKeep)
        // console.log("Back Run Contract Address:", process.env.executorContractAddress)

    }

    console.log("Back Run Contract Address:", process.env.executorContractAddress)
    console.log("MevShareNode:", MevShareNode)    

    MevShareNode.onmessage = async (event) => {
        try {
            // Handle the incoming event
            const data = JSON.parse(event.data)
            console.log("New transaction with hash: ", new Date(), " UTC ", data.hash)

            if (data.logs == null) {return}

            // Loop through all the logs in the transaction
            console.log("Transaction has logs, parsing them")
            for (let i = 0; i < data.logs.length; i++) {
                console.log(data.logs[i])
                if (data.logs[i].topics[0] != config.syncTopic) {continue} // Skip if it isn't a sync event
                const firstPair = data.logs[i].address // Get the address of the first pair, which is the address the logs are coming from

                console.log("Transaction trading on Uniswap v2 pool detected! Pool address:", firstPair)

                const [token0, token1, factoryToCheck] = await poolManager.checkPool(firstPair) // Get the pool and the other factory we need to check
                if (token0 == false || token1 == false || factoryToCheck == false) {return} // These are false if the pool does not have a WETH pair

                const secondPair = await poolManager.checkFactory(factoryToCheck, token0, token1) // Check if the other factory has the pool too
                if (secondPair == false) {return} // If it doesn't, stop here

                await bundleExecutor.execute(firstPair, secondPair, data.hash) // Execute the bundle if we've made it this far
            }
        } catch (err) {
            console.error("onmessage error:", err)
        }
    };
    MevShareNode.onerror = (error) => {
        // Handle the error
        console.error(error);
        console.log("eRRorz occured");
    }
}

main()


/*
const yargs = require('yargs');
const ethers = require('ethers');
const EventSource = require('eventsource');
const PoolManager = require('./poolManager.js');
const BundleExecutor = require('./bundleExecutor.js');
const { FlashbotsBundleProvider } = require('@flashbots/ethers-provider-bundle');
const config = require('./utils/config.json');
require('dotenv').config();

// =========================
//   GLOBAL CRASH PROTECTION
//========================= 

process.on('unhandledRejection', (reason) => {
    console.error('[FATAL] Unhandled Rejection:', reason);
});

process.on('uncaughtException', (err) => {
    console.error('[FATAL] Uncaught Exception:', err);
});

// =========================
//   MAIN
//========================= 

async function main() {
    const argv = yargs(process.argv.slice(2))
        .options({
            network: {
                alias: 'n',
                demandOption: true,
                type: 'string'
            }
        }).argv;

    const provider = new ethers.providers.JsonRpcProvider(process.env.rpcUrl);
    const signer = new ethers.Wallet(process.env.privateKey, provider);
    const flashbotsBundleProvider =
        await FlashbotsBundleProvider.create(provider, signer);

    const poolManager = new PoolManager(provider, argv.network);

    console.log('==============================');
    console.log('MEV BOT STARTING');
    console.log('Wallet:', signer.address);
    console.log('Network:', argv.network);
    console.log('RPC:', process.env.rpcUrl);
    console.log('Executor:', process.env.executorContractAddress);
    console.log('==============================');

    let mevUrl, bundleApi;

    switch (argv.network) {
        case 'mainnet':
            mevUrl = config.mainnetMevShareNode;
            bundleApi = config.mainnetBundleAPI;
            break;
        case 'goerli':
            mevUrl = config.goerliMevShareNode;
            bundleApi = config.goerliBundleAPI;
            break;
        case 'sepolia':
            mevUrl = config.sepoliaMevShareNode;
            bundleApi = config.sepoliaBundleAPI;
            break;
        case 'matic':
            mevUrl = config.maticMevShareNode;
            bundleApi = config.maticBundleAPI;
            break;
        default:
            throw new Error('Unsupported network');
    }

    const bundleExecutor = new BundleExecutor(
        signer,
        flashbotsBundleProvider,
        process.env.executorContractAddress,
        bundleApi,
        config.percentageToKeep
    );

    let mevStream;

    const handleMessage = async (event) => {
        try {
            const data = JSON.parse(event.data);

            if (!data.logs) return;

            for (const log of data.logs) {
                if (log.topics[0] !== config.syncTopic) continue;

                const firstPair = log.address;

                const [token0, token1, factoryToCheck] =
                    await poolManager.checkPool(firstPair);

                if (!token0 || !token1 || !factoryToCheck) continue;

                const secondPair =
                    await poolManager.checkFactory(factoryToCheck, token0, token1);

                if (!secondPair) continue;

                await bundleExecutor.execute(
                    firstPair,
                    secondPair,
                    data.hash
                );
            }
        } catch (err) {
            console.error('[STREAM ERROR]', err);
        }
    };

    const startMevStream = () => {
        console.log('[MEV] Connecting to MEV-Share...');
        mevStream = new EventSource(mevUrl);

        mevStream.onmessage = handleMessage;

        mevStream.onerror = (err) => {
            console.error('[MEV] Connection lost. Reconnecting...', err);
            mevStream.close();

            setTimeout(startMevStream, 3000);
        };
    };

    startMevStream();

    // =========================
    //   HEARTBEAT
    //========================= 

    setInterval(async () => {
        try {
            const block = await provider.getBlockNumber();
            console.log(`[HEARTBEAT] Alive | Block ${block}`);
        } catch (err) {
            console.error('[HEARTBEAT ERROR]', err);
        }
    }, 30_000);
}

main();
*/