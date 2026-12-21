// ============================================================
//  Acarajé do Eder - Script do Cardápio Interativo
// ============================================================

const PIX_CONFIG = {
  chave: '85852674532' // Altere aqui caso sua chave PIX seja CPF, e-mail, aleatória ou outro telefone
};

const HISTORICO_STORAGE_KEY = 'acaraje_do_eder_historico_pedidos_v1';
const MAX_ITENS_HISTORICO = 50;

let temMesa = null; // 'sim' | 'nao' | null
let precisaTroco = null; // 'sim' | 'nao' | null
let pixFeedbackTimer = null;

/**
 * Formata um número como moeda brasileira (R$ 0,00).
 * @param {number} valor
 * @returns {string}
 */
function formatarReais(valor) {
  return valor.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}

/**
 * Converte texto digitado em valor numérico (reais), aceitando vírgula ou ponto.
 * @param {string} texto
 * @returns {number|null}
 */
function parseValorMonetario(texto) {
  if (!texto) return null;
  let limpo = texto.replace(/[^\d.,]/g, '').trim();
  if (!limpo) return null;

  if (limpo.includes(',')) {
    limpo = limpo.replace(/\./g, '').replace(',', '.');
  } else {
    const partes = limpo.split('.');
    if (partes.length > 2) {
      limpo = partes.slice(0, -1).join('') + '.' + partes[partes.length - 1];
    }
  }

  const numero = Number(limpo);
  if (!Number.isFinite(numero) || numero < 0) return null;
  return Math.round(numero * 100) / 100;
}

/**
 * Coleta todos os itens com quantidade maior que zero.
 * @returns {{ itens: Array<{nome: string, qtd: number, subtotal: number}>, total: number }}
 */
function coletarItensSelecionados() {
  const cards = document.querySelectorAll('.item-card');
  const itens = [];
  let total = 0;

  cards.forEach(card => {
    const nome = card.querySelector('.item-info h3').textContent.trim();
    const qtd = parseInt(card.querySelector('.qtd').textContent, 10) || 0;
    const preco = parseFloat(card.querySelector('.item-subtotal').dataset.preco) || 0;

    if (qtd > 0) {
      const subtotal = preco * qtd;
      total += subtotal;
      itens.push({ nome, qtd, subtotal });
    }
  });

  return { itens, total: Math.round(total * 100) / 100 };
}

/**
 * Retorna os dados atuais de atendimento e mesa selecionados.
 * @returns {{ tipoEntrega: string, temMesa: string|null, numeroMesa: string }}
 */
function obterDetalhesAtendimento() {
  const radioSelecionado = document.querySelector('input[name="tipo_entrega"]:checked');
  const tipoEntrega = radioSelecionado ? radioSelecionado.value : '';
  const inputMesa = document.getElementById('numero-mesa');
  const numeroMesa = inputMesa ? inputMesa.value.trim() : '';

  return { tipoEntrega, temMesa, numeroMesa };
}

/**
 * Retorna os dados atuais de pagamento e cálculo de troco.
 * @param {number} totalAtual
 */
function obterDetalhesPagamento(totalAtual) {
  const radioPagamento = document.querySelector('input[name="forma_pagamento"]:checked');
  const formaPagamento = radioPagamento ? radioPagamento.value : '';
  const inputDinheiro = document.getElementById('valor-pago-dinheiro');
  const textoDigitado = inputDinheiro ? inputDinheiro.value.trim() : '';
  const valorPago = parseValorMonetario(textoDigitado);

  const totalCentavos = Math.round(totalAtual * 100);
  const pagoCentavos = valorPago !== null ? Math.round(valorPago * 100) : null;
  const trocoCentavos = pagoCentavos !== null ? pagoCentavos - totalCentavos : null;
  const troco = trocoCentavos !== null ? trocoCentavos / 100 : null;
  const valorSuficiente = pagoCentavos !== null && pagoCentavos > 0 && pagoCentavos >= totalCentavos;

  return {
    formaPagamento,
    precisaTroco,
    textoDigitado,
    valorPago,
    troco,
    valorSuficiente
  };
}

/**
 * Altera a quantidade de um item e atualiza tudo na tela.
 * @param {HTMLElement} btn  - Botão clicado (+ ou -)
 * @param {number}      diff - +1 para adicionar, -1 para remover
 */
function alterarQtd(btn, diff) {
  const card = btn.closest('.item-card');
  const qtdEl = card.querySelector('.qtd');
  const subtotalEl = card.querySelector('.item-subtotal');
  const preco = parseFloat(subtotalEl.dataset.preco) || 0;

  let qtd = (parseInt(qtdEl.textContent, 10) || 0) + diff;
  if (qtd < 0) qtd = 0;

  qtdEl.textContent = qtd;
  subtotalEl.textContent = formatarReais(preco * qtd);
  card.classList.toggle('selecionado', qtd > 0);

  limparAvisosPedido();
  atualizarResumo();
}

/**
 * Remove todos os avisos de validação e destaques de erro do DOM.
 */
function limparAvisosPedido() {
  const avisoPedido = document.getElementById('aviso-pedido');
  const avisoTexto = document.getElementById('aviso-pedido-texto');
  if (avisoPedido) {
    avisoPedido.hidden = true;
    avisoPedido.className = 'aviso-pedido';
  }
  if (avisoTexto) {
    avisoTexto.textContent = '';
  }

  document.querySelectorAll('.aviso-campo').forEach(el => {
    el.hidden = true;
    el.textContent = '';
  });

  document.querySelectorAll('.campo-invalido').forEach(el => {
    el.classList.remove('campo-invalido');
  });
}

/**
 * Exibe um aviso de erro ou confirmação diretamente no DOM do site.
 * @param {string} mensagem
 * @param {{ tipo?: 'erro'|'sucesso', campoErroId?: string|null, alvoFoco?: HTMLElement|null, destacarElemento?: HTMLElement|null }} [opcoes]
 */
function exibirAvisoPedido(mensagem, opcoes = {}) {
  const {
    tipo = 'erro',
    campoErroId = null,
    alvoFoco = null,
    destacarElemento = null
  } = opcoes;

  limparAvisosPedido();

  const avisoPedido = document.getElementById('aviso-pedido');
  const avisoTexto = document.getElementById('aviso-pedido-texto');
  if (avisoPedido && avisoTexto) {
    avisoTexto.textContent = mensagem;
    avisoPedido.className = `aviso-pedido ${tipo}`;
    avisoPedido.hidden = false;
  }

  if (campoErroId) {
    const campoErro = document.getElementById(campoErroId);
    if (campoErro) {
      campoErro.textContent = mensagem;
      campoErro.hidden = false;
    }
  }

  if (destacarElemento) {
    destacarElemento.classList.add('campo-invalido');
  }

  if (alvoFoco && typeof alvoFoco.focus === 'function') {
    alvoFoco.scrollIntoView({ behavior: 'smooth', block: 'center' });
    alvoFoco.focus({ preventScroll: true });
  } else if (avisoPedido) {
    avisoPedido.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }
}

/**
 * Atualiza a exibição da seção de mesa conforme o tipo de atendimento.
 */
function atualizarVisibilidadeMesa() {
  const { tipoEntrega } = obterDetalhesAtendimento();
  const secaoMesa = document.getElementById('secao-mesa');
  const isLocal = tipoEntrega === 'Consumir no local';

  secaoMesa.hidden = !isLocal;

  if (!isLocal) {
    definirEstadoMesa(null, false);
  }

  atualizarResumo();
}

/**
 * Define se o cliente possui mesa ou não e controla o campo da numeração.
 * @param {'sim'|'nao'|null} escolha
 * @param {boolean} focarCampo
 */
function definirEstadoMesa(escolha, focarCampo = true) {
  temMesa = escolha;

  const btnSim = document.getElementById('btn-mesa-sim');
  const btnNao = document.getElementById('btn-mesa-nao');
  const campoMesa = document.getElementById('campo-numero-mesa');
  const inputMesa = document.getElementById('numero-mesa');

  btnSim.classList.toggle('ativo', escolha === 'sim');
  btnSim.setAttribute('aria-pressed', String(escolha === 'sim'));

  btnNao.classList.toggle('ativo', escolha === 'nao');
  btnNao.setAttribute('aria-pressed', String(escolha === 'nao'));

  const mostrarNumero = escolha === 'sim';
  campoMesa.hidden = !mostrarNumero;

  if (mostrarNumero && focarCampo) {
    inputMesa.focus();
  } else if (!mostrarNumero) {
    inputMesa.value = '';
  }

  atualizarResumo();
}

/**
 * Alterna os painéis de PIX, Dinheiro e Cartão conforme a forma de pagamento selecionada.
 */
function atualizarVisibilidadePagamento() {
  const radioPagamento = document.querySelector('input[name="forma_pagamento"]:checked');
  const formaPagamento = radioPagamento ? radioPagamento.value : '';
  const secaoPix = document.getElementById('secao-pix');
  const secaoDinheiro = document.getElementById('secao-dinheiro');
  const secaoCartao = document.getElementById('secao-cartao');
  const cartaoTitulo = document.getElementById('cartao-titulo');

  const isPix = formaPagamento === 'Pix';
  const isDinheiro = formaPagamento === 'Dinheiro';
  const isCartao = formaPagamento === 'Cartão de Crédito' || formaPagamento === 'Cartão de Débito';

  if (secaoPix) secaoPix.hidden = !isPix;
  if (secaoDinheiro) secaoDinheiro.hidden = !isDinheiro;
  if (secaoCartao) secaoCartao.hidden = !isCartao;

  if (isCartao && cartaoTitulo) {
    cartaoTitulo.textContent = `Pagamento via ${formaPagamento}`;
  }

  if (!isDinheiro) {
    definirEstadoTroco(null, false);
  }

  atualizarResumo();
}

/**
 * Define se o cliente vai precisar de troco e controla o campo do valor pago.
 * @param {'sim'|'nao'|null} escolha
 * @param {boolean} focarCampo
 */
function definirEstadoTroco(escolha, focarCampo = true) {
  precisaTroco = escolha;

  const btnSim = document.getElementById('btn-troco-sim');
  const btnNao = document.getElementById('btn-troco-nao');
  const campoValor = document.getElementById('campo-valor-troco');
  const inputDinheiro = document.getElementById('valor-pago-dinheiro');
  const trocoResultado = document.getElementById('troco-resultado');

  if (btnSim) {
    btnSim.classList.toggle('ativo', escolha === 'sim');
    btnSim.setAttribute('aria-pressed', String(escolha === 'sim'));
  }

  if (btnNao) {
    btnNao.classList.toggle('ativo', escolha === 'nao');
    btnNao.setAttribute('aria-pressed', String(escolha === 'nao'));
  }

  const mostrarValor = escolha === 'sim';
  if (campoValor) campoValor.hidden = !mostrarValor;

  if (mostrarValor && focarCampo && inputDinheiro) {
    inputDinheiro.focus();
  } else if (!mostrarValor) {
    if (inputDinheiro) inputDinheiro.value = '';
    if (trocoResultado) {
      trocoResultado.hidden = true;
      trocoResultado.textContent = '';
      trocoResultado.className = 'troco-resultado';
    }
  }

  atualizarResumo();
}

/**
 * Atualiza os dados de chave e valor do PIX na tela.
 * @param {number} total
 */
function atualizarPix(total) {
  const valorInfo = document.getElementById('pix-valor-info');
  const chaveTexto = document.getElementById('pix-chave-texto');

  if (chaveTexto) {
    chaveTexto.textContent = PIX_CONFIG.chave;
  }

  if (valorInfo) {
    valorInfo.innerHTML =
      total > 0
        ? `Valor do pedido: <strong>${formatarReais(total)}</strong>`
        : 'Selecione os itens acima para ver o valor do pedido.';
  }
}

/**
 * Atualiza a exibição do cálculo de troco na tela.
 * @param {number} total
 * @param {ReturnType<typeof obterDetalhesPagamento>} pagamento
 */
function atualizarCalculoTroco(total, pagamento) {
  const trocoResultado = document.getElementById('troco-resultado');
  if (!trocoResultado) return;

  if (pagamento.formaPagamento !== 'Dinheiro' || pagamento.precisaTroco !== 'sim') {
    trocoResultado.hidden = true;
    trocoResultado.textContent = '';
    trocoResultado.className = 'troco-resultado';
    return;
  }

  if (!pagamento.textoDigitado) {
    trocoResultado.hidden = true;
    trocoResultado.textContent = '';
    trocoResultado.className = 'troco-resultado';
    return;
  }

  trocoResultado.hidden = false;

  if (pagamento.valorPago === null || pagamento.valorPago <= 0) {
    trocoResultado.className = 'troco-resultado erro';
    trocoResultado.textContent = 'Informe um valor válido em reais (ex.: 50,00).';
    return;
  }

  if (total <= 0) {
    trocoResultado.className = 'troco-resultado info';
    trocoResultado.innerHTML = `Valor em dinheiro: <strong>${formatarReais(pagamento.valorPago)}</strong> · Selecione os itens do cardápio para calcular o troco.`;
    return;
  }

  if (!pagamento.valorSuficiente) {
    const faltam = Math.max(0, total - pagamento.valorPago);
    trocoResultado.className = 'troco-resultado erro';
    trocoResultado.innerHTML = `Valor insuficiente: faltam <strong>${formatarReais(faltam)}</strong> para o total de <strong>${formatarReais(total)}</strong>.`;
    return;
  }

  if (pagamento.troco === 0) {
    trocoResultado.className = 'troco-resultado sucesso';
    trocoResultado.innerHTML = `Pagamento em dinheiro: <strong>${formatarReais(pagamento.valorPago)}</strong> · <strong>Não haverá troco (valor exato).</strong>`;
    return;
  }

  trocoResultado.className = 'troco-resultado sucesso';
  trocoResultado.innerHTML =
    `Pagamento em dinheiro: <strong>${formatarReais(pagamento.valorPago)}</strong><br>` +
    `Troco a receber: <strong>${formatarReais(pagamento.troco)}</strong>`;
}

/**
 * Copia a chave PIX para a área de transferência e mostra confirmação visual.
 */
async function copiarChavePix() {
  const feedback = document.getElementById('pix-feedback');
  const btnCopiar = document.getElementById('btn-copiar-pix');
  let copiado = false;

  if (navigator.clipboard && window.isSecureContext) {
    try {
      await navigator.clipboard.writeText(PIX_CONFIG.chave);
      copiado = true;
    } catch (_) {
      copiado = false;
    }
  }

  if (!copiado) {
    const tempInput = document.createElement('textarea');
    tempInput.value = PIX_CONFIG.chave;
    tempInput.setAttribute('readonly', '');
    tempInput.style.position = 'fixed';
    tempInput.style.opacity = '0';
    document.body.appendChild(tempInput);
    tempInput.select();
    try {
      copiado = document.execCommand('copy');
    } catch (_) {
      copiado = false;
    }
    document.body.removeChild(tempInput);
  }

  if (feedback) {
    feedback.hidden = false;
    feedback.textContent = copiado
      ? 'Chave Pix copiada! Cole no aplicativo do seu banco.'
      : `Não foi possível copiar automaticamente. Copie manualmente: ${PIX_CONFIG.chave}`;
  }

  if (btnCopiar && copiado) {
    btnCopiar.textContent = 'Chave PIX copiada!';
    btnCopiar.classList.add('copiado');
  }

  if (pixFeedbackTimer) clearTimeout(pixFeedbackTimer);
  pixFeedbackTimer = setTimeout(() => {
    if (btnCopiar) {
      btnCopiar.textContent = 'Copiar chave PIX';
      btnCopiar.classList.remove('copiado');
    }
    if (feedback) {
      feedback.hidden = true;
      feedback.textContent = '';
    }
  }, 3000);
}

/**
 * Formata o campo de dinheiro quando o usuário sai do campo (blur).
 */
function formatarCampoDinheiroAoSair() {
  const inputDinheiro = document.getElementById('valor-pago-dinheiro');
  if (!inputDinheiro) return;
  const valor = parseValorMonetario(inputDinheiro.value);
  if (valor !== null && valor > 0) {
    inputDinheiro.value = valor.toLocaleString('pt-BR', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2
    });
    atualizarResumo();
  }
}

/**
 * Recalcula o resumo do pedido, atendimento, pagamento e total na tela.
 */
function atualizarResumo() {
  const { itens, total } = coletarItensSelecionados();
  const resumoItens = document.getElementById('resumo-itens');
  const resumoAtendimento = document.getElementById('resumo-atendimento');
  const resumoPagamento = document.getElementById('resumo-pagamento');
  const totalEl = document.getElementById('total-geral');

  if (itens.length === 0) {
    resumoItens.innerHTML = '<p class="resumo-vazio">Nenhum item selecionado ainda...</p>';
  } else {
    resumoItens.innerHTML = itens
      .map(
        item => `
        <div class="resumo-linha">
          <span>${item.qtd}× ${item.nome}</span>
          <span>${formatarReais(item.subtotal)}</span>
        </div>`
      )
      .join('');
  }

  const { tipoEntrega, numeroMesa } = obterDetalhesAtendimento();
  if (itens.length > 0 && tipoEntrega) {
    let textoAtendimento = `Atendimento: ${tipoEntrega}`;
    if (tipoEntrega === 'Consumir no local') {
      if (temMesa === 'sim') {
        textoAtendimento += numeroMesa
          ? ` · Mesa Nº ${numeroMesa} (entrega pelo garçom)`
          : ' · Com mesa (informe o número abaixo)';
      } else if (temMesa === 'nao') {
        textoAtendimento += ' · Sem mesa';
      }
    }
    resumoAtendimento.textContent = textoAtendimento;
    resumoAtendimento.hidden = false;
  } else {
    resumoAtendimento.hidden = true;
    resumoAtendimento.textContent = '';
  }

  const pagamento = obterDetalhesPagamento(total);
  atualizarPix(total);
  atualizarCalculoTroco(total, pagamento);

  if (resumoPagamento) {
    if (itens.length > 0 && pagamento.formaPagamento) {
      const rotuloPagamento = pagamento.formaPagamento === 'Pix' ? 'PIX' : pagamento.formaPagamento;
      let textoPagamento = `Pagamento: ${rotuloPagamento}`;

      if (pagamento.formaPagamento === 'Dinheiro') {
        if (pagamento.precisaTroco === 'nao') {
          textoPagamento += ' · Não precisa de troco';
        } else if (pagamento.precisaTroco === 'sim') {
          if (pagamento.valorPago === null || pagamento.valorPago <= 0) {
            textoPagamento += ' · Com troco (informe o valor abaixo)';
          } else if (!pagamento.valorSuficiente) {
            textoPagamento += ` · Valor informado (${formatarReais(pagamento.valorPago)}) menor que o total`;
          } else if (pagamento.troco === 0) {
            textoPagamento += ` · Pagar com ${formatarReais(pagamento.valorPago)} (sem troco)`;
          } else {
            textoPagamento += ` · Pagar com ${formatarReais(pagamento.valorPago)} · Troco: ${formatarReais(pagamento.troco)}`;
          }
        } else {
          textoPagamento += ' · Informe se precisa de troco abaixo';
        }
      } else if (
        pagamento.formaPagamento === 'Cartão de Crédito' ||
        pagamento.formaPagamento === 'Cartão de Débito'
      ) {
        textoPagamento += ' · Pagar na retirada';
      }

      resumoPagamento.textContent = textoPagamento;
      resumoPagamento.hidden = false;
    } else {
      resumoPagamento.hidden = true;
      resumoPagamento.textContent = '';
    }
  }

  totalEl.textContent = formatarReais(total);
}

/**
 * Valida os dados, monta a mensagem e abre o WhatsApp para enviar o pedido.
 */
function enviarPedido() {
  limparAvisosPedido();

  const { itens, total } = coletarItensSelecionados();
  if (itens.length === 0) {
    exibirAvisoPedido('Selecione pelo menos um item antes de enviar o pedido!', {
      campoErroId: 'erro-itens',
      destacarElemento: document.querySelector('.resumo-box')
    });
    return;
  }

  const nomeInput = document.getElementById('nome');
  const nome = nomeInput.value.trim();
  const obs = document.getElementById('obs').value.trim();

  if (!nome) {
    exibirAvisoPedido('Por favor, informe seu nome.', {
      campoErroId: 'erro-nome',
      alvoFoco: nomeInput,
      destacarElemento: nomeInput
    });
    return;
  }

  const { tipoEntrega, numeroMesa } = obterDetalhesAtendimento();
  if (!tipoEntrega) {
    exibirAvisoPedido('Por favor, selecione como deseja receber o pedido.', {
      campoErroId: 'erro-atendimento',
      alvoFoco: document.getElementById('ConsumirLocal'),
      destacarElemento: document.querySelector('[aria-label="Tipo de atendimento"]')
    });
    return;
  }

  if (tipoEntrega === 'Consumir no local') {
    if (temMesa === null) {
      exibirAvisoPedido('Por favor, informe se você está em uma mesa (Sim ou Não).', {
        campoErroId: 'erro-mesa',
        alvoFoco: document.getElementById('btn-mesa-sim'),
        destacarElemento: document.getElementById('secao-mesa')
      });
      return;
    }

    if (temMesa === 'sim') {
      const mesaInt = parseInt(numeroMesa, 10);
      if (!numeroMesa || Number.isNaN(mesaInt) || mesaInt <= 0) {
        const inputMesa = document.getElementById('numero-mesa');
        exibirAvisoPedido('Por favor, informe a numeração da mesa para o garçom entregar o pedido.', {
          campoErroId: 'erro-mesa',
          alvoFoco: inputMesa,
          destacarElemento: inputMesa
        });
        return;
      }
    }
  }

  const pagamento = obterDetalhesPagamento(total);
  if (!pagamento.formaPagamento) {
    exibirAvisoPedido('Por favor, selecione a forma de pagamento (Pix, Dinheiro ou Cartão).', {
      campoErroId: 'erro-pagamento',
      alvoFoco: document.getElementById('pagamento-pix'),
      destacarElemento: document.querySelector('[aria-label="Forma de pagamento"]')
    });
    return;
  }

  if (pagamento.formaPagamento === 'Dinheiro') {
    if (pagamento.precisaTroco === null) {
      exibirAvisoPedido('Por favor, informe se vai precisar de troco (Sim ou Não).', {
        campoErroId: 'erro-dinheiro',
        alvoFoco: document.getElementById('btn-troco-sim'),
        destacarElemento: document.getElementById('secao-dinheiro')
      });
      return;
    }

    if (pagamento.precisaTroco === 'sim') {
      const inputDinheiro = document.getElementById('valor-pago-dinheiro');
      if (pagamento.valorPago === null || pagamento.valorPago <= 0) {
        exibirAvisoPedido('Por favor, informe quanto vai pagar em dinheiro para calcularmos o troco.', {
          campoErroId: 'erro-dinheiro',
          alvoFoco: inputDinheiro,
          destacarElemento: inputDinheiro
        });
        return;
      }

      if (!pagamento.valorSuficiente) {
        exibirAvisoPedido('O valor em dinheiro informado é menor que o total do pedido.', {
          campoErroId: 'erro-dinheiro',
          alvoFoco: inputDinheiro,
          destacarElemento: inputDinheiro
        });
        return;
      }
    }
  }

  // --- Monta mensagem ---
  const data = new Date();
  const hora = data.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
  const listaItens = itens
    .map(item => `  • ${item.qtd}× ${item.nome} — ${formatarReais(item.subtotal)}`)
    .join('\n');

  let msg = `*PEDIDO - Acarajé do Eder*\n`;
  msg += `Horário: ${hora}\n\n`;
  msg += `*Cliente:* ${nome}\n`;
  msg += `*Atendimento:* ${tipoEntrega}\n`;

  if (tipoEntrega === 'Consumir no local') {
    if (temMesa === 'sim') {
      msg += `*Mesa:* Nº ${parseInt(numeroMesa, 10)} (Entregar na mesa)\n`;
    } else {
      msg += `*Mesa:* Sem mesa\n`;
    }
  }

  msg += `\n*Itens do Pedido:*\n`;
  msg += listaItens;
  msg += `\n\n*Total: ${ formatarReais(total) }*`;

  if ( pagamento.formaPagamento === 'Pix') {
    msg += `\n*Pagamento:* Pix`;
    msg += `\n*Chave Pix:* ${PIX_CONFIG.chave}`;
  } else if ( pagamento.formaPagamento === 'Dinheiro') {
    msg += `\n*Pagamento:* Dinheiro`;
    if ( pagamento.precisaTroco === 'nao') {
      msg += `\n*Troco:* Não precisa (valor exato)`;
    } else {
      msg += `\n*Vai pagar com:* ${formatarReais( pagamento.valorPago)}`;
      msg += `\n*Troco a receber:* ${formatarReais( pagamento.troco)}`;
    }
  } else {
    msg += `\n*Pagamento:* ${ pagamento.formaPagamento} (pagar na retirada)`;
  }

  if (obs) {
    msg += `\n\n*Observações:* ${obs}`;
  }

  msg += `\n\n_Pedido feito pelo Cardápio Virtual_`;
  msg += `\n\n_Kel Designer_`;

  // --- Abre WhatsApp ---
  const numero = '557481398197'; // 55 (Brasil) + DDD + número sem traço/espaço
  const urlWhatsApp = `https://wa.me/${ numero }?text=${encodeURIComponent(msg)}`;

  salvarPedidoNoHistorico({
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    dataHora: data.toISOString(),
    nome,
    tipoEntrega,
    temMesa: tipoEntrega === 'Consumir no local' ? temMesa : null,
    numeroMesa: tipoEntrega === 'Consumir no local' && temMesa === 'sim' ? parseInt(numeroMesa, 10) : null,
    itens,
    total,
    formaPagamento: pagamento.formaPagamento,
    precisaTroco: pagamento.formaPagamento === 'Dinheiro' ? pagamento.precisaTroco : null,
    valorPago: pagamento.formaPagamento === 'Dinheiro' && pagamento.precisaTroco === 'sim' ? pagamento.valorPago : null,
    troco: pagamento.formaPagamento === 'Dinheiro' && pagamento.precisaTroco === 'sim' ? pagamento.troco : null,
    obs
  });

  exibirAvisoPedido('Pedido salvo no histórico! Abrindo o WhatsApp para enviar seu pedido.', {
    tipo: 'sucesso'
  });

  window.open(urlWhatsApp, '_blank');
}

/**
 * Lê a lista de pedidos salvos no localStorage do navegador.
 * @returns {Array<Object>}
 */
function carregarHistoricoCompras() {
  try {
    const bruto = localStorage.getItem(HISTORICO_STORAGE_KEY);
    if (!bruto) return [];
    const lista = JSON.parse(bruto);
    return Array.isArray(lista) ? lista : [];
  } catch (_) {
    return [];
  }
}

/**
 * Grava a lista de pedidos no localStorage do navegador.
 * @param {Array<Object>} lista
 */
function gravarHistoricoCompras(lista) {
  try {
    localStorage.setItem(HISTORICO_STORAGE_KEY, JSON.stringify(lista));
  } catch (_) {
    // Ignora falhas de armazenamento (ex.: navegação privada ou cota excedida)
  }
}

/**
 * Adiciona um pedido ao início do histórico e atualiza a exibição.
 * @param {Object} pedido
 */
function salvarPedidoNoHistorico(pedido) {
  const historico = carregarHistoricoCompras();
  historico.unshift(pedido);
  if (historico.length > MAX_ITENS_HISTORICO) {
    historico.length = MAX_ITENS_HISTORICO;
  }
  gravarHistoricoCompras(historico);
  renderizarHistoricoCompras();
}

/**
 * Remove um pedido específico do histórico pelo ID.
 * @param {string} idPedido
 */
function removerPedidoDoHistorico(idPedido) {
  const atualizado = carregarHistoricoCompras().filter(pedido => pedido.id !== idPedido);
  gravarHistoricoCompras(atualizado);
  renderizarHistoricoCompras();
}

/**
 * Limpa todo o histórico salvo no navegador.
 */
function limparTodoHistorico() {
  try {
    localStorage.removeItem(HISTORICO_STORAGE_KEY);
  } catch (_) {
    // Ignora falhas de armazenamento
  }
  const confirmacao = document.getElementById('historico-confirmacao');
  if (confirmacao) confirmacao.hidden = true;
  renderizarHistoricoCompras();
}

/**
 * Recarrega os itens de um pedido salvo no cardápio atual.
 * @param {Object} pedido
 */
function repetirPedidoDoHistorico(pedido) {
  const quantidadesPorNome = new Map();
  if (Array.isArray(pedido.itens)) {
    pedido.itens.forEach(item => {
      quantidadesPorNome.set(item.nome, Number(item.qtd) || 0);
    });
  }

  document.querySelectorAll('.item-card').forEach(card => {
    const nomeItem = card.querySelector('.item-info h3').textContent.trim();
    const qtdEl = card.querySelector('.qtd');
    const subtotalEl = card.querySelector('.item-subtotal');
    const preco = parseFloat(subtotalEl.dataset.preco) || 0;
    const qtd = quantidadesPorNome.get(nomeItem) || 0;

    qtdEl.textContent = qtd;
    subtotalEl.textContent = formatarReais(preco * qtd);
    card.classList.toggle('selecionado', qtd > 0);
  });

  if (pedido.nome) {
    const inputNome = document.getElementById('nome');
    if (inputNome && !inputNome.value.trim()) {
      inputNome.value = pedido.nome;
    }
  }

  atualizarResumo();
  exibirAvisoPedido('Itens do pedido anterior carregados no carrinho!', {
    tipo: 'sucesso'
  });

  const resumo = document.getElementById('resumo');
  if (resumo) {
    resumo.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
}

/**
 * Formata data e hora de um pedido salvo para exibição em pt-BR.
 * @param {string} isoString
 * @returns {string}
 */
function formatarDataHistorico(isoString) {
  const data = new Date(isoString);
  if (Number.isNaN(data.getTime())) return '';
  return data.toLocaleString('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit'
  });
}

/**
 * Renderiza os pedidos salvos na seção de Histórico de Compras.
 */
function renderizarHistoricoCompras() {
  const listaEl = document.getElementById('historico-lista');
  const btnLimpar = document.getElementById('btn-limpar-historico');
  const confirmacao = document.getElementById('historico-confirmacao');
  if (!listaEl) return;

  const historico = carregarHistoricoCompras();

  if (btnLimpar) {
    btnLimpar.hidden = historico.length === 0;
  }
  if (confirmacao && historico.length === 0) {
    confirmacao.hidden = true;
  }

  listaEl.innerHTML = '';

  if (historico.length === 0) {
    const vazio = document.createElement('p');
    vazio.className = 'resumo-vazio';
    vazio.textContent = 'Nenhuma compra registrada neste navegador ainda.';
    listaEl.appendChild(vazio);
    return;
  }

  historico.forEach(pedido => {
    const card = document.createElement('article');
    card.className = 'historico-card';

    const cabecalho = document.createElement('div');
    cabecalho.className = 'historico-card-cabecalho';

    const titulo = document.createElement('span');
    titulo.className = 'historico-card-titulo';
    titulo.textContent = pedido.nome || 'Cliente';

    const dataSpan = document.createElement('span');
    dataSpan.className = 'historico-card-data';
    dataSpan.textContent = formatarDataHistorico(pedido.dataHora);

    cabecalho.appendChild(titulo);
    cabecalho.appendChild(dataSpan);
    card.appendChild(cabecalho);

    const ul = document.createElement('ul');
    ul.className = 'historico-card-itens';
    (pedido.itens || []).forEach(item => {
      const li = document.createElement('li');
      const nomeSpan = document.createElement('span');
      nomeSpan.textContent = `${item.qtd}× ${item.nome}`;
      const valorSpan = document.createElement('span');
      valorSpan.textContent = formatarReais(Number(item.subtotal) || 0);
      li.appendChild(nomeSpan);
      li.appendChild(valorSpan);
      ul.appendChild(li);
    });
    card.appendChild(ul);

    const meta = document.createElement('p');
    meta.className = 'historico-card-meta';
    const partesMeta = [];
    if (pedido.tipoEntrega) {
      let textoAtendimento = pedido.tipoEntrega;
      if (pedido.tipoEntrega === 'Consumir no local') {
        if (pedido.temMesa === 'sim' && pedido.numeroMesa) {
          textoAtendimento += ` (Mesa Nº ${pedido.numeroMesa})`;
        } else if (pedido.temMesa === 'nao') {
          textoAtendimento += ' (Sem mesa)';
        }
      }
      partesMeta.push(textoAtendimento);
    }
    if (pedido.formaPagamento) {
      let textoPag = pedido.formaPagamento;
      if (pedido.formaPagamento === 'Dinheiro') {
        if (pedido.precisaTroco === 'nao') {
          textoPag += ' (sem troco)';
        } else if (pedido.precisaTroco === 'sim' && pedido.troco != null) {
          textoPag += ` (troco: ${formatarReais(Number(pedido.troco) || 0)})`;
        }
      }
      partesMeta.push(textoPag);
    }
    meta.textContent = partesMeta.join(' · ');
    card.appendChild(meta);

    if (pedido.obs) {
      const obsEl = document.createElement('p');
      obsEl.className = 'historico-card-meta';
      obsEl.textContent = `Obs: ${pedido.obs}`;
      card.appendChild(obsEl);
    }

    const rodape = document.createElement('div');
    rodape.className = 'historico-card-rodape';

    const totalEl = document.createElement('span');
    totalEl.className = 'historico-card-total';
    totalEl.textContent = `Total: ${formatarReais(Number(pedido.total) || 0)}`;

    const acoes = document.createElement('div');
    acoes.className = 'historico-card-acoes';

    const btnRepetir = document.createElement('button');
    btnRepetir.type = 'button';
    btnRepetir.className = 'btn-repetir-pedido';
    btnRepetir.textContent = 'Repetir pedido';
    btnRepetir.addEventListener('click', () => repetirPedidoDoHistorico(pedido));

    const btnRemover = document.createElement('button');
    btnRemover.type = 'button';
    btnRemover.className = 'btn-remover-historico';
    btnRemover.textContent = 'Remover';
    btnRemover.addEventListener('click', () => removerPedidoDoHistorico(pedido.id));

    acoes.appendChild(btnRepetir);
    acoes.appendChild(btnRemover);

    rodape.appendChild(totalEl);
    rodape.appendChild(acoes);
    card.appendChild(rodape);

    listaEl.appendChild(card);
  });
}

/**
 * Desmarca todas as opções de atendimento, mesa, pagamento e troco ao carregar/recarregar.
 */
function limparSelecoesAoCarregar() {
  document.querySelectorAll('input[name="tipo_entrega"], input[name="forma_pagamento"]').forEach(radio => {
    radio.checked = false;
  });

  definirEstadoMesa(null, false);
  definirEstadoTroco(null, false);
  atualizarVisibilidadeMesa();
  atualizarVisibilidadePagamento();
  limparAvisosPedido();
}

/**
 * Inicializa os eventos da página quando o DOM estiver pronto.
 */
function inicializarCardapio() {
  const inputNome = document.getElementById('nome');
  if (inputNome) {
    inputNome.addEventListener('input', limparAvisosPedido);
  }

  const btnFecharAviso = document.getElementById('btn-fechar-aviso');
  if (btnFecharAviso) {
    btnFecharAviso.addEventListener('click', limparAvisosPedido);
  }

  const radiosEntrega = document.querySelectorAll('input[name="tipo_entrega"]');
  radiosEntrega.forEach(radio => {
    radio.addEventListener('change', () => {
      limparAvisosPedido();
      atualizarVisibilidadeMesa();
    });
  });

  const btnMesaSim = document.getElementById('btn-mesa-sim');
  const btnMesaNao = document.getElementById('btn-mesa-nao');
  const inputMesa = document.getElementById('numero-mesa');

  if (btnMesaSim) {
    btnMesaSim.addEventListener('click', () => {
      limparAvisosPedido();
      definirEstadoMesa('sim');
    });
  }

  if (btnMesaNao) {
    btnMesaNao.addEventListener('click', () => {
      limparAvisosPedido();
      definirEstadoMesa('nao');
    });
  }

  if (inputMesa) {
    inputMesa.addEventListener('input', () => {
      limparAvisosPedido();
      atualizarResumo();
    });
  }

  const radiosPagamento = document.querySelectorAll('input[name="forma_pagamento"]');
  radiosPagamento.forEach(radio => {
    radio.addEventListener('change', () => {
      limparAvisosPedido();
      atualizarVisibilidadePagamento();
    });
  });

  const btnCopiarPix = document.getElementById('btn-copiar-pix');
  if (btnCopiarPix) {
    btnCopiarPix.addEventListener('click', copiarChavePix);
  }

  const btnTrocoSim = document.getElementById('btn-troco-sim');
  const btnTrocoNao = document.getElementById('btn-troco-nao');
  const inputDinheiro = document.getElementById('valor-pago-dinheiro');

  if (btnTrocoSim) {
    btnTrocoSim.addEventListener('click', () => {
      limparAvisosPedido();
      definirEstadoTroco('sim');
    });
  }

  if (btnTrocoNao) {
    btnTrocoNao.addEventListener('click', () => {
      limparAvisosPedido();
      definirEstadoTroco('nao');
    });
  }

  if (inputDinheiro) {
    inputDinheiro.addEventListener('input', () => {
      limparAvisosPedido();
      atualizarResumo();
    });
    inputDinheiro.addEventListener('blur', formatarCampoDinheiroAoSair);
  }

  const elementoAno = document.getElementById('ano-atual');
  if (elementoAno) {
    elementoAno.textContent = new Date().getFullYear();
  }

  const btnLimparHistorico = document.getElementById('btn-limpar-historico');
  const confirmacaoHistorico = document.getElementById('historico-confirmacao');
  const btnConfirmarLimpar = document.getElementById('btn-confirmar-limpar');
  const btnCancelarLimpar = document.getElementById('btn-cancelar-limpar');

  if (btnLimparHistorico && confirmacaoHistorico) {
    btnLimparHistorico.addEventListener('click', () => {
      confirmacaoHistorico.hidden = false;
    });
  }

  if (btnCancelarLimpar && confirmacaoHistorico) {
    btnCancelarLimpar.addEventListener('click', () => {
      confirmacaoHistorico.hidden = true;
    });
  }

  if (btnConfirmarLimpar) {
    btnConfirmarLimpar.addEventListener('click', limparTodoHistorico);
  }

  limparSelecoesAoCarregar();
  renderizarHistoricoCompras();
}

document.addEventListener('DOMContentLoaded', inicializarCardapio);
window.addEventListener('pageshow', event => {
  if (event.persisted) {
    limparSelecoesAoCarregar();
  }
});

/**
 * Script da numeração da mesa
 */
(function () {
  var mesa = new URLSearchParams(window.location.search).get('mesa');
  if (!mesa) return;
  var numero = parseInt(mesa, 10);
  if (isNaN(numero) || numero < 1 || numero > 10) return;
  function clicarTexto(texto) {
    var els = document.querySelectorAll('button, [role="button"], label, input[type="radio"]');
    for (var i = 0; i < els.length; i++) {
      var t = (els[i].textContent || els[i].value || '').trim();
      if (t === texto) { els[i].click(); return true; }
    }
    return false;
  }
  function preencherMesa() {
    clicarTexto('Consumir no local');
    setTimeout(function () {
      clicarTexto('Sim, tenho mesa');
      setTimeout(function () {
        var campos = document.querySelectorAll('input');
        for (var j = 0; j < campos.length; j++) {
          var campo = campos[j];
          var dica = (campo.placeholder || '') + ' ' + (campo.id || '') + ' ' + (campo.name || '');
          if (/Ex\.:?\s*5|mesa/i.test(dica) && campo.type !== 'radio' && campo.type !== 'checkbox') {
            campo.value = numero;
            campo.dispatchEvent(new Event('input', { bubbles: true }));
            campo.dispatchEvent(new Event('change', { bubbles: true }));
            break;
          }
        }
      }, 150);
    }, 150);
  }
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', function () { setTimeout(preencherMesa, 300); });
  } else { setTimeout(preencherMesa, 300); }
})();