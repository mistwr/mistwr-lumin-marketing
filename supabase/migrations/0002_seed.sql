-- Ângulos de copy e biblioteca global de referências (estruturas que convertem)

insert into angles(key, name, description) values
 ('offer','Oferta / desconto','Preço ou desconto em destaque, prazo claro, CTA direto'),
 ('testimonial','Testemunho','Citação real de cliente, nome e foto ou estrelas, prova social'),
 ('before_after','Antes / depois','Contraste visual entre o problema e o resultado'),
 ('problem_solution','Problema → solução','Começa na dor do público, termina no produto como resposta'),
 ('faq','Pergunta frequente','Responde a uma objeção comum de forma simples'),
 ('behind','Bastidores','Mostra pessoas, processo ou loja — gera confiança'),
 ('comparison','Comparação','Nós vs. alternativa, em lista lado a lado'),
 ('urgency','Urgência','Stock limitado, últimos dias, evento com data'),
 ('hero','Produto em destaque','Produto grande, benefício principal numa frase'),
 ('tip','Dica útil','Conteúdo educativo ligado ao produto, guarda e partilha'),
 ('ugc','UGC','Estilo vídeo/foto de cliente real, câmara na mão, autêntico'),
 ('seasonal','Sazonal','Data comemorativa ou estação ligada à oferta')
on conflict (key) do nothing;

insert into refs(name, niche, format, angle, blueprint) values
-- Geral
 ('Preço gigante','geral','feed','offer','Fundo na cor primária da marca. Produto recortado à direita ocupando 55% da área. À esquerda, preço enorme em tipografia bold, por baixo o preço antigo riscado. Faixa inferior com CTA em botão de cor de contraste e logo pequeno no canto superior esquerdo.'),
 ('Citação com estrelas','geral','feed','testimonial','Fundo claro neutro. Cinco estrelas no topo centradas. Citação curta do cliente entre aspas grandes, tipografia serif, centrada. Nome do cliente e cidade por baixo. Produto pequeno no canto inferior direito, logo no inferior esquerdo.'),
 ('Ecrã dividido antes/depois','geral','feed','before_after','Imagem dividida verticalmente ao meio. Lado esquerdo dessaturado com etiqueta "ANTES". Lado direito vibrante com etiqueta "DEPOIS" na cor primária. Linha divisória branca. Título curto no topo a atravessar as duas metades.'),
 ('Pergunta no topo','geral','story','problem_solution','Formato vertical 9:16. Pergunta provocadora em letras grandes no terço superior. Pessoa ou cena que representa a dor no centro. No terço inferior, produto com benefício numa frase e seta a apontar para CTA "Saber mais".'),
 ('Lista de benefícios','geral','feed','hero','Produto ao centro sobre fundo com gradiente subtil das cores da marca. Quatro ícones com benefícios curtos dispostos à volta do produto, ligados por linhas finas. Título no topo, logo em baixo.'),
 ('Nós vs eles','geral','feed','comparison','Tabela de duas colunas. Coluna esquerda com logo da marca e visto verde em cada linha. Coluna direita "Outros" com cruz cinzenta. 4 a 5 linhas de critérios. Título no topo "Porque escolher [marca]".'),
 ('Contagem decrescente','geral','story','urgency','Fundo escuro. Número grande de dias/horas restantes no centro com brilho na cor primária. Texto "Últimos dias" por cima. Produto em baixo e CTA em botão.'),
 ('Nota adesiva','geral','square','tip','Foto de secretária ou balcão realista. Nota adesiva amarela em destaque com dica manuscrita. Produto discreto ao lado. Sem logo grande, só marca d''água pequena.'),
 ('Bastidores com equipa','geral','feed','behind','Fotografia natural da equipa a trabalhar, luz quente. Caixa de texto semi-transparente em baixo com frase curta sobre o processo. Logo no canto.'),
 ('FAQ em cartão','geral','square','faq','Cartão branco centrado com cantos arredondados sobre fundo da cor primária. Pergunta em bold no topo do cartão, resposta curta em 2 linhas por baixo. Ícone de ponto de interrogação grande e suave atrás.'),
 ('Selfie de cliente','geral','story','ugc','Estilo fotografia de telemóvel, ligeiramente imperfeita, pessoa real a segurar o produto e a sorrir. Texto estilo legenda do Instagram sobreposto: frase curta na primeira pessoa. Sem gráficos de marca, só @marca pequeno.'),
 ('Data especial','geral','feed','seasonal','Composição com elementos da época (ex.: Natal, verão, regresso às aulas) à volta do produto. Título com a data e oferta. Cores da marca misturadas com cores da época.'),
-- E-commerce / moda
 ('Flat lay de produto','ecommerce','square','hero','Vista de cima, produto e acessórios organizados em grelha num fundo de textura. Etiqueta com preço junto ao produto. Título minimalista no topo.'),
 ('Modelo + preço','moda','story','offer','Modelo de corpo inteiro com a peça, fundo de estúdio da cor primária. Preço em círculo no canto superior direito. Texto "Nova coleção" vertical no lado esquerdo.'),
 ('Grelha de 4 produtos','ecommerce','feed','hero','Grelha 2×2 com quatro produtos, cada um com nome e preço por baixo. Faixa no topo com título da coleção e faixa em baixo com CTA.'),
-- Restauração
 ('Prato em close-up','restauracao','feed','hero','Fotografia de perto do prato, vapor visível, luz lateral quente. Nome do prato em tipografia elegante no canto inferior esquerdo, preço discreto. Logo pequeno.'),
 ('Menu do dia','restauracao','story','offer','Fundo de ardósia ou papel. Lista do menu do dia com 3 a 4 itens e preço total em destaque. Foto pequena circular do prato principal.'),
-- Imobiliário
 ('Casa com dados','imobiliario','feed','hero','Fotografia exterior ou sala principal ocupando 70%. Faixa inferior com ícones: tipologia, área m², localização e preço. Logo da agência no canto.'),
 ('Acabado de vender','imobiliario','square','testimonial','Foto da casa com selo diagonal "VENDIDO" na cor primária. Frase do cliente por baixo. Contacto do agente.'),
-- Serviços / B2B
 ('Número de impacto','b2b','feed','problem_solution','Fundo escuro elegante. Número grande (ex.: percentagem de poupança) a ocupar metade da imagem na cor primária. Frase curta explicativa por baixo. Logo e CTA "Pedir proposta".'),
 ('Print de produto','b2b','landscape','hero','Mockup de portátil ou telemóvel com o ecrã do produto, ligeiramente inclinado. Título à esquerda com benefício principal e 3 bullets curtos.'),
 ('Caso de sucesso','b2b','feed','testimonial','Logo do cliente no topo, métrica de resultado em grande, citação curta do decisor com foto circular e cargo.'),
-- Telecom / energia (Soluções Diferentes)
 ('Fatura antes/depois','telecom','feed','before_after','Duas faturas estilizadas lado a lado: esquerda com valor alto a vermelho riscado, direita com valor novo a verde. Seta entre elas. Título "Quanto pagas por mês?".'),
 ('Pacote em cartão','telecom','story','offer','Cartão grande centrado com nome do pacote, ícones (fibra, TV, telemóvel) e preço mensal enorme. Texto pequeno de condições em baixo. Fundo com cores da marca.'),
 ('Pergunta poupança','energia','feed','problem_solution','Pessoa a olhar para fatura com expressão preocupada, luz natural. Texto grande: "E se pagasses menos luz já este mês?". CTA "Simular grátis".'),
-- Beleza / saúde / fitness
 ('Rotina em passos','beleza','story','tip','Três passos numerados na vertical, cada um com o produto pequeno e uma frase. Fundo pastel com textura suave.'),
 ('Textura macro','beleza','square','hero','Close-up macro da textura do produto (creme, sérum) com gota a cair. Nome do produto elegante por baixo.'),
 ('Transformação fitness','fitness','feed','before_after','Duas fotos lado a lado com datas, tom motivacional. Faixa com número de semanas e nome do programa.'),
-- Animais / hotelaria
 ('Animal feliz','pets','feed','hero','Animal de estimação a interagir com o produto, fotografia natural ao ar livre. Título divertido curto e logo.'),
 ('Vista do quarto','hotelaria','story','hero','Vista da janela ou varanda ao pôr do sol, quarto desfocado em primeiro plano. Texto "Reserva direta = melhor preço". CTA.'),
-- Carrosséis
 ('Carrossel educativo','geral','feed','tip','Carrossel de 5 slides. Slide 1: título-gancho grande. Slides 2-4: um ponto por slide com número grande e frase curta. Slide 5: produto + CTA. Mesmo fundo e tipografia em todos.'),
 ('Carrossel mitos','geral','feed','faq','Carrossel de 4 slides. Cada slide: "MITO" riscado em cima, "VERDADE" em baixo na cor primária. Último slide com CTA.'),
-- Email
 ('Email oferta','geral','email','offer','Email: logo no topo, imagem hero do produto, título com a oferta, parágrafo curto, botão grande de CTA, 3 produtos em grelha, rodapé simples.'),
 ('Email newsletter','geral','email','tip','Email: cabeçalho com logo, título editorial, 3 blocos de conteúdo com imagem à esquerda e texto à direita, CTA final, rodapé.'),
 ('Email boas-vindas','geral','email','hero','Email: mensagem pessoal do fundador com foto pequena, 3 benefícios em ícones, código de desconto em caixa destacada, botão.'),
 ('Email carrinho','ecommerce','email','urgency','Email: "Esqueceste-te de algo?", imagem do produto, preço, botão "Voltar ao carrinho", nota de stock limitado.')
on conflict do nothing;
