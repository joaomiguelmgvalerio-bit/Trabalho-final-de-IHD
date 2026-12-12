document.addEventListener("DOMContentLoaded", () => {

    const campoPesquisa = document.getElementById("pesquisa");
    const botaoLimpar = document.getElementById("limparPesquisa");
    const caixaResultados = document.getElementById("resultadosPesquisa");
    const formulario = document.getElementById("formPesquisa");

    if (!campoPesquisa || !botaoLimpar || !caixaResultados) {
        return;
    }

    const paginas = [
        {
            ficheiro: "index.html",
            nome: "Home"
        },
        {
            ficheiro: "projeto.html",
            nome: "Projeto"
        },
        {
            ficheiro: "autores.html",
            nome: "Ficha Técnica"
        }
    ];

    let indicePesquisa = [];
    let indicePronto = false;
    let erroCarregamento = false;
    let pesquisaAtual = "";

    // Remove acentos e ignora maiúsculas/minúsculas.
    function normalizar(texto) {
        return texto
            .normalize("NFD")
            .replace(/[\u0300-\u036f]/g, "")
            .toLocaleLowerCase("pt");
    }

    // Cria identificadores para cada secção da página.
    function prepararSecoes(documento, ficheiro) {

        const titulos = documento.querySelectorAll(
            "#texto h2, #textoProjeto h2"
        );

        const secoes = [];

        titulos.forEach((titulo, indice) => {

            const id = "secao-" + (indice + 1);
            titulo.id = id;

            let elementos = [titulo];
            let textoCompleto = titulo.textContent + " ";

            let elemento = titulo.nextElementSibling;

            // Recolhe o conteúdo até ao próximo título h2.
            while (elemento && elemento.tagName !== "H2") {

                elementos.push(elemento);
                textoCompleto += " " + elemento.textContent;

                // Também considera o texto alternativo das imagens.
                if (elemento.querySelectorAll) {
                    elemento.querySelectorAll("img[alt]").forEach(imagem => {
                        textoCompleto += " " + imagem.alt;
                    });
                }

                elemento = elemento.nextElementSibling;
            }

            secoes.push({
                pagina: ficheiro,
                id: id,
                titulo: titulo.textContent.trim(),
                texto: textoCompleto.trim(),
                normalizado: normalizar(textoCompleto),
                elementos: elementos
            });
        });

        return secoes;
    }

    // Prepara a página atual.
    const paginaAtual = window.location.pathname.split("/").pop() || "index.html";

    const secoesAtuais = prepararSecoes(document, paginaAtual);

    // Constrói o índice de pesquisa das três páginas.
    async function carregarIndice() {

        try {

            const pedidos = paginas.map(async pagina => {

                // A página atual já está carregada.
                if (pagina.ficheiro === paginaAtual) {
                    return secoesAtuais;
                }

                const resposta = await fetch(pagina.ficheiro);

                if (!resposta.ok) {
                    throw new Error("Não foi possível carregar " + pagina.ficheiro);
                }

                const html = await resposta.text();
                const documento = new DOMParser().parseFromString(
                    html,
                    "text/html"
                );

                return prepararSecoes(documento, pagina.ficheiro);
            });

            const resultados = await Promise.all(pedidos);

            indicePesquisa = resultados.flat();
            indicePronto = true;

        } catch (erro) {

            console.error("Erro ao carregar as páginas para pesquisa:", erro);
            erroCarregamento = true;

        }
    }

    // Obtém os termos da pesquisa.
    function obterTermos(termo) {
        return normalizar(termo)
            .trim()
            .split(/\s+/)
            .filter(palavra => palavra.length > 0);
    }

    // Cria um excerto à volta da primeira ocorrência.
    function criarExcerto(texto, termo) {

        const textoNormalizado = normalizar(texto);
        const termos = obterTermos(termo);

        let posicao = -1;

        for (const palavra of termos) {
            const encontrada = textoNormalizado.indexOf(palavra);

            if (encontrada !== -1 && (posicao === -1 || encontrada < posicao)) {
                posicao = encontrada;
            }
        }

        if (posicao === -1) {
            return texto.substring(0, 160) + "...";
        }

        const inicio = Math.max(0, posicao - 65);
        const fim = Math.min(texto.length, posicao + 110);

        let excerto = texto.substring(inicio, fim).trim();

        if (inicio > 0) {
            excerto = "..." + excerto;
        }

        if (fim < texto.length) {
            excerto += "...";
        }

        return excerto;
    }

    // Conta quantas vezes os termos aparecem.
    function calcularRelevancia(secao, termos) {

        let pontuacao = 0;

        termos.forEach(termo => {

            let posicao = 0;

            while ((posicao = secao.normalizado.indexOf(termo, posicao)) !== -1) {
                pontuacao++;
                posicao += termo.length;
            }

            if (normalizar(secao.titulo).includes(termo)) {
                pontuacao += 5;
            }

        });

        return pontuacao;
    }

    // Destaca os termos encontrados sem destruir o HTML da página.
    function criarPadraoDestaque(termo) {

        const mapaAcentos = {
            a: "aáàâãä",
            e: "eéèêë",
            i: "iíìîï",
            o: "oóòôõö",
            u: "uúùûü",
            c: "cç",
            n: "nñ"
        };

        const caracteres = normalizar(termo).split("");

        const padrao = caracteres.map(caracter => {

            if (mapaAcentos[caracter]) {
                return "[" + mapaAcentos[caracter] + "]";
            }

            return caracter.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

        }).join("");

        return new RegExp(padrao, "gi");
    }

    function destacarTexto(elemento, termos) {

        const arvore = document.createTreeWalker(
            elemento,
            NodeFilter.SHOW_TEXT,
            {
                acceptNode(no) {

                    if (!no.nodeValue.trim()) {
                        return NodeFilter.FILTER_REJECT;
                    }

                    const pai = no.parentElement;

                    if (
                        !pai ||
                        pai.closest("script, style, mark, textarea, input")
                    ) {
                        return NodeFilter.FILTER_REJECT;
                    }

                    return NodeFilter.FILTER_ACCEPT;
                }
            }
        );

        const nos = [];

        while (arvore.nextNode()) {
            nos.push(arvore.currentNode);
        }

        nos.forEach(no => {

            const texto = no.nodeValue;
            const fragmento = document.createDocumentFragment();

            const ocorrencias = [];

            termos.forEach(termo => {

                if (!termo) return;

                const padrao = criarPadraoDestaque(termo);
                let resultado;

                while ((resultado = padrao.exec(texto)) !== null) {
                    ocorrencias.push({
                        inicio: resultado.index,
                        fim: resultado.index + resultado[0].length
                    });

                    if (resultado[0].length === 0) {
                        padrao.lastIndex++;
                    }
                }
            });

            ocorrencias.sort((a, b) => a.inicio - b.inicio);

            const semSobreposicoes = [];

            ocorrencias.forEach(ocorrencia => {

                const ultima = semSobreposicoes[semSobreposicoes.length - 1];

                if (!ultima || ocorrencia.inicio >= ultima.fim) {
                    semSobreposicoes.push(ocorrencia);
                } else if (ocorrencia.fim > ultima.fim) {
                    ultima.fim = ocorrencia.fim;
                }

            });

            if (semSobreposicoes.length === 0) {
                return;
            }

            let posicao = 0;

            semSobreposicoes.forEach(ocorrencia => {

                if (ocorrencia.inicio > posicao) {
                    fragmento.appendChild(
                        document.createTextNode(
                            texto.substring(posicao, ocorrencia.inicio)
                        )
                    );
                }

                const marca = document.createElement("mark");

                marca.textContent = texto.substring(
                    ocorrencia.inicio,
                    ocorrencia.fim
                );

                fragmento.appendChild(marca);
                posicao = ocorrencia.fim;

            });

            if (posicao < texto.length) {
                fragmento.appendChild(
                    document.createTextNode(texto.substring(posicao))
                );
            }

            no.parentNode.replaceChild(fragmento, no);

        });
    }

    // Apresenta os resultados na caixa da navbar.
    function mostrarResultados(resultados, termo) {

        caixaResultados.innerHTML = "";
        caixaResultados.hidden = false;

        if (resultados.length === 0) {

            const mensagem = document.createElement("div");
            mensagem.className = "resultado-mensagem";
            mensagem.textContent = "Não foram encontrados resultados.";

            caixaResultados.appendChild(mensagem);
            return;
        }

        const limite = 10;

        resultados.slice(0, limite).forEach(resultado => {

            const ligacao = document.createElement("a");
            ligacao.className = "resultado-item";

            ligacao.href =
                resultado.pagina +
                "#" +
                resultado.id +
                "?q=" +
                encodeURIComponent(termo);

            // A query deve ser enviada antes do fragmento.
            ligacao.href =
                resultado.pagina +
                "?q=" +
                encodeURIComponent(termo) +
                "#" +
                resultado.id;

            const pagina = paginas.find(
                item => item.ficheiro === resultado.pagina
            );

            const nomePagina = document.createElement("span");
            nomePagina.className = "resultado-pagina";
            nomePagina.textContent = pagina ? pagina.nome : resultado.pagina;

            const titulo = document.createElement("span");
            titulo.className = "resultado-titulo";
            titulo.textContent = resultado.titulo;

            const excerto = document.createElement("span");
            excerto.className = "resultado-excerto";
            excerto.textContent = resultado.excerto;

            ligacao.appendChild(nomePagina);
            ligacao.appendChild(titulo);
            ligacao.appendChild(excerto);

            caixaResultados.appendChild(ligacao);

        });

        if (resultados.length > limite) {

            const mensagem = document.createElement("div");
            mensagem.className = "resultado-mensagem";
            mensagem.textContent =
                "A mostrar os primeiros " + limite +
                " resultados. Refina a pesquisa para encontrares outros.";

            caixaResultados.appendChild(mensagem);
        }
    }

    // Executa a pesquisa.
    async function executarPesquisa() {

        const termo = campoPesquisa.value.trim();
        pesquisaAtual = termo;

        caixaResultados.innerHTML = "";

        if (termo.length < 2) {
            caixaResultados.hidden = true;
            return;
        }

        caixaResultados.hidden = false;

        const mensagem = document.createElement("div");
        mensagem.className = "resultado-mensagem";
        mensagem.textContent = "A pesquisar nas três páginas...";
        caixaResultados.appendChild(mensagem);

        if (!indicePronto && !erroCarregamento) {
            await carregarIndice();
        }

        if (pesquisaAtual !== termo) {
            return;
        }

        if (erroCarregamento) {

            caixaResultados.innerHTML = "";

            const erro = document.createElement("div");
            erro.className = "resultado-mensagem";
            erro.textContent =
                "Não foi possível carregar todas as páginas. Abre o site através de um servidor local, por exemplo, o Live Server.";

            caixaResultados.appendChild(erro);
            return;
        }

        const termos = obterTermos(termo);

        const resultados = indicePesquisa
            .filter(secao =>
                termos.every(palavra => secao.normalizado.includes(palavra))
            )
            .map(secao => ({
                pagina: secao.pagina,
                id: secao.id,
                titulo: secao.titulo,
                excerto: criarExcerto(secao.texto, termo),
                relevancia: calcularRelevancia(secao, termos)
            }))
            .sort((a, b) => b.relevancia - a.relevancia);

        mostrarResultados(resultados, termo);
    }

    // Pesquisa enquanto o utilizador escreve.
    let temporizadorPesquisa;

    campoPesquisa.addEventListener("input", () => {

        clearTimeout(temporizadorPesquisa);

        temporizadorPesquisa = setTimeout(() => {
            executarPesquisa();
        }, 250);

    });

    // Evita que o formulário recarregue a página.
    if (formulario) {
        formulario.addEventListener("submit", event => {
            event.preventDefault();
            executarPesquisa();
        });
    }

    // Limpa a pesquisa.
    function limparPesquisa() {

        campoPesquisa.value = "";
        caixaResultados.innerHTML = "";
        caixaResultados.hidden = true;
        pesquisaAtual = "";

        document.querySelectorAll("#texto mark, #textoProjeto mark").forEach(marca => {
            const texto = document.createTextNode(marca.textContent);
            marca.replaceWith(texto);
        });

        campoPesquisa.focus();
    }

    botaoLimpar.addEventListener("click", limparPesquisa);

    // Fecha os resultados quando se clica fora da pesquisa.
    document.addEventListener("click", event => {

        if (!event.target.closest(".pesquisa-container")) {
            caixaResultados.hidden = true;
        }

    });

    // Escape fecha os resultados.
    campoPesquisa.addEventListener("keydown", event => {

        if (event.key === "Escape") {
            caixaResultados.hidden = true;
            campoPesquisa.blur();
        }

    });

    // Quando se chega a uma página através de um resultado,
    // volta a mostrar a pesquisa e destaca os termos encontrados.
    async function tratarLigacaoDePesquisa() {

        const parametros = new URLSearchParams(window.location.search);
        const termo = parametros.get("q");
        const idSecao = window.location.hash.substring(1);

        if (!termo || !idSecao) {
            return;
        }

        campoPesquisa.value = termo;

        const secao = document.getElementById(idSecao);

        if (!secao) {
            return;
        }

        const termos = obterTermos(termo);

        const elementos = [secao];
        let elemento = secao.nextElementSibling;

        while (elemento && elemento.tagName !== "H2") {
            elementos.push(elemento);
            elemento = elemento.nextElementSibling;
        }

        elementos.forEach(item => {
            destacarTexto(item, termos);
        });

        setTimeout(() => {
            secao.scrollIntoView({
                behavior: "smooth",
                block: "start"
            });
        }, 150);

    }

    tratarLigacaoDePesquisa();

});