/*! Bismark Intro 1.0 — animación de entrada / pantalla de carga
 *
 *  INTEGRACIÓN MÍNIMA (pégalo justo después de <body>):
 *
 *    <div id="bismark-intro" style="position:fixed;inset:0;z-index:9999;background:#0A0A0A"></div>
 *    <script src="bismark-intro.js"></script>
 *    <script>BismarkIntro.mount({ container: '#bismark-intro' });</script>
 *
 *  El div con estilo inline evita que se vea la web antes de que cargue el script.
 *  La salida se dispara sola con el evento `load` de la página (autoReady: true).
 *  Si el contenido tarda más, el monograma se queda respirando hasta que llegue
 *  `load` (o hasta `maxWait`). Nunca se repite la introducción.
 *
 *  ESCENA: el nombre BISMARK se escribe de izquierda a derecha; las letras se
 *  recogen en la B, que viaja al centro y toma la forma de la B del monograma;
 *  el cuadro aparece a su alrededor y la B se calca en él (queda hueca, como en
 *  el logotipo). Un reflejo azul eléctrico cruza el monograma y la intro sale.
 *
 *  CONTROL MANUAL (SPA, datos propios, fuentes, etc.):
 *
 *    const intro = BismarkIntro.mount({ container: '#bismark-intro', autoReady: false });
 *    Promise.all([cargarDatos(), document.fonts.ready]).then(() => intro.ready());
 *
 *  OPCIONES (todas opcionales):
 *    container      Elemento o selector. Si se omite, se crea un overlay en <body>.
 *    preset         'agil' (cambios decididos con reposos breves) | 'suave' (fases
 *                   encadenadas). Ambas duran ~2 s.
 *    background     '#0A0A0A'   Negro del fondo (se le añade una luz radial muy sutil).
 *    glow           '#0066FF'   Azul eléctrico del halo detrás del monograma.
 *    ink            '#FFFFFF'   Color de las letras y del monograma.
 *    autoReady      true        Llama a ready() con window 'load'.
 *    minTime        (exitAt)    Momento más temprano (s) en que puede empezar la salida.
 *                               1.26 sale justo al formarse el monograma, sin reflejo.
 *    maxWait        10          Segundos máximos de espera antes de salir sí o sí.
 *    reducedMotion  'auto'      'auto' respeta prefers-reduced-motion; true/false lo fuerza.
 *    speed          1           Velocidad de reproducción (útil para revisar la animación).
 *    rush           1           Multiplicador de velocidad cuando ready() llega ANTES de
 *                               minTime: si la página ya cargó, el resto de la animación
 *                               se acelera (p. ej. 2 = al doble) hasta salir; la salida
 *                               corre a `speed`.
 *    zIndex         9999
 *    removeOnDone   true        Elimina el overlay del DOM al terminar.
 *    onDone         fn          Callback al terminar. También se emite el evento
 *                               'bismark-intro:done' en document.
 *
 *  Mientras la intro está activa, <html> lleva la clase `bismark-intro-active`
 *  (útil para pausar animaciones propias del hero hasta que termine).
 *
 *  API de la instancia: ready(), replay(), destroy(), state ('playing'|'holding'|'exiting'|'done').
 */
(function (global) {
  'use strict';
  var NS = 'http://www.w3.org/2000/svg';

  // Letras de BISMARK vectorizadas del logotipo oficial, ya colocadas en el
  // lienzo de la intro (1000 × 640: palabra centrada de 840 de ancho).
  var LETTERS = [
    // B
    'M85 263C80.5 263.3 80.4 263.4 80.1 269.4C79.8 277.6 80.2 373.7 80.6 374.7C81.4 376.8 79.3 376.7 118.2 376.6C152.3 376.6 153.5 376.6 156 375.9C157.4 375.6 159.7 375.1 161.1 374.9C168.3 373.9 176.6 369.8 180.7 365.3C182.6 363.2 185.6 358 186.8 354.7C188.3 350.4 188.4 339.7 187 335.6C184 327.3 179.5 322.7 171.5 319.9C166.5 318.2 166.5 317 171.7 314.5C175.7 312.5 179.5 309 181.2 305.7C183.7 300.7 184.4 291 182.6 285.1C179.7 275.3 170.8 267.2 160.7 265C159 264.6 156.8 264.1 155.8 263.8C154.8 263.5 151.6 263.2 148.3 263C142.2 262.7 90.3 262.7 85 263ZM116.6 288.4C115 289.2 114.8 290.5 115 297.6C115.2 304.8 115.5 305.9 117.1 306.5C117.6 306.7 122.5 306.9 128.2 307C137.3 307.2 138.7 307.2 140.4 306.7C145.2 305.3 147.5 302.4 147.5 297.6C147.5 293.6 145.9 291 142.2 289.2C140.1 288.2 140.1 288.2 128.7 288.1C121 288 117.1 288.1 116.6 288.4ZM116.7 330.9C115.3 331.5 115.2 332.2 115.2 341.1C115.1 352.6 113.5 351.4 129 351.4C143 351.4 143.9 351.3 146.5 349.2C150.4 346 151.6 343 150.8 339.1C149.9 335.3 148.1 333 144.5 331.4C143 330.7 142.6 330.6 130.2 330.6C121.6 330.5 117.1 330.6 116.7 330.9Z',
    // I
    'M211.1 263.1C207.5 263.4 207.8 262.1 207.6 282.4C207.6 292 207.5 316.3 207.5 336.5C207.5 370 207.6 373.2 208.1 374.3C209.1 376.6 208.8 376.6 225.7 376.5C242.3 376.4 241.6 376.5 242.4 374.3C242.9 373.1 242.9 265.7 242.4 264.6C242.3 264.1 241.8 263.5 241.4 263.3C240.6 262.9 214.6 262.7 211.1 263.1Z',
    // S
    'M304.7 261.2C300.7 261.8 293.4 263.3 292.7 263.7C292.4 263.8 290.6 264.5 288.7 265.1C278.8 268.4 270.9 275 267.2 282.9C262 294.2 263 306.8 269.7 315.8C275.2 322.9 281.8 326.8 293.8 329.8C296.7 330.6 300.1 331.5 301.4 331.9C302.8 332.4 304.8 332.9 305.9 333.1C307 333.3 308.7 333.7 309.7 334.1C310.8 334.4 312.9 335 314.5 335.2C324.9 336.9 330.8 340 331.4 343.9C331.6 344.8 331.5 346.1 331.2 347.1C330.5 350.3 325.9 353.7 320.9 354.8C318.5 355.3 311.4 355.2 308.8 354.7C303.8 353.6 299.7 350.4 297.5 345.8C295.8 342.2 295.7 342 294.9 341.6C293.7 341 264.9 341.4 263.8 342.1C262.3 343 262.1 344.4 262.7 348.4C263.7 355.5 266.3 360.3 272.9 366.9C276.4 370.5 276.8 370.8 280.1 372.3C292.3 378 306.4 380.2 322 378.7C326.9 378.2 335.1 376.7 337.8 375.7C338.5 375.4 340.1 375 341.3 374.8C344.5 374.1 351 371.3 353.5 369.6C356.7 367.3 357.5 366.6 360.6 363.1C364.5 358.6 366.3 354.9 367.6 348.7C368.9 342.3 368.9 339.3 367.6 334C364.7 322.4 356.1 314.4 342 309.9C336.7 308.3 335.1 307.8 324.6 305.2C323.4 304.9 320.6 304.4 318.4 304C306.4 302.3 300.3 298.7 300.3 293.5C300.3 290.3 302.4 288.1 307 286.5C310.6 285.2 317.4 285.2 320.7 286.5C325.3 288.3 327.2 290.2 328.7 294.2C329.9 297.5 328.5 297.2 345.8 297.3C362.3 297.4 363 297.4 363.9 295.8C364.9 293.8 363.7 286.8 361.7 282.8C357.9 275.1 350.5 268.6 342.4 265.8C340.7 265.2 338.4 264.4 337.5 264C335.3 263.2 331.2 262.1 327.4 261.5C322.8 260.8 309 260.6 304.7 261.2Z',
    // M
    'M390.2 263C385.3 263.3 385.6 262.5 385.3 275.4C385.2 281.2 385.1 305.4 385.2 329.4C385.3 371.7 385.3 372.9 385.9 374.1C387.1 376.6 387 376.5 402.4 376.5C417.5 376.5 417.5 376.6 418.4 374.3C418.9 373.3 418.9 369.7 418.9 341.3C418.8 307.8 418.8 308 420.2 308.5C421 308.8 422.4 312.2 422.9 315.3C423.1 317 423.9 320 424.6 322.1C428.9 334.6 430.7 340.5 433.6 351.6C434.2 353.9 435.2 357.1 435.8 358.7C436.5 360.3 437 361.8 437 362C437 362.7 440.9 374.1 441.4 374.9C442.4 376.4 443.1 376.5 456.6 376.6C471.2 376.7 470.2 377 471.8 371.8C472.3 370.2 473.1 367.7 473.7 366.2C474.3 364.7 475.3 361.1 476 358.2C476.7 355.4 477.5 352.3 477.8 351.4C478.2 350.5 478.5 349.1 478.7 348.3C478.8 347.5 479.2 346.1 479.5 345.1C479.8 344.2 480.8 340.9 481.6 337.8C482.4 334.8 483.3 331.5 483.7 330.5C484.1 329.6 484.7 327.5 485.2 325.8C486.9 319.4 488.2 314.3 488.5 312.6C489.1 309.7 490.9 308 491.7 309.6C491.9 310 492 324.4 492.1 341.7C492.1 368.6 492.2 373.4 492.6 374.4C493.5 376.6 493.1 376.5 508.7 376.6C524.3 376.7 524.1 376.7 525.4 374.6C526 373.5 526 373.4 526 319.7C525.9 260.1 526.1 264.2 523.8 263.3C522.4 262.7 479.1 262.8 477.9 263.4C476.8 264 475.7 265.6 475.4 267.2C475.3 267.8 474.7 269.5 474.1 271C473.5 272.4 472.3 276 471.4 279.1C470.5 282.1 469.1 286.3 468.4 288.3C467.7 290.4 466.5 294.8 465.7 298.1C464.9 301.4 463.9 304.9 463.6 305.7C462.6 308.3 460.8 314.5 459.5 319.4C458.3 324.5 457.5 326.4 456.5 326.7C455 327.2 454.4 326.3 452.9 321.1C452.4 319.2 451.7 316.7 451.3 315.4C450.9 314.2 450.2 311.5 449.6 309.4C448.7 305.9 447.9 303.4 445.7 296.8C445.2 295.2 444.4 292.5 444 290.6C443 286.9 441.5 281.8 439.1 274.5C438.3 272 437.3 269 436.9 267.7C436.1 265 435.3 263.7 433.9 263.1C432.7 262.7 397.5 262.6 390.2 263Z',
    // A
    'M581.4 263.2C580 263.8 579.3 264.9 577.7 269.5C576.9 271.7 575.3 275.7 574.2 278.3C573.1 280.8 571.8 284.3 571.3 286C570.1 290 565.8 302 564.4 305.2C563.4 307.7 558.6 320.5 556.1 327.6C555.4 329.8 554.3 332.6 553.8 333.7C552 337.6 546.4 351.7 545.5 354.3C545.1 355.8 543.9 359 542.9 361.6C539.2 370.9 538.3 374.6 539.4 375.6C540.4 376.5 540.8 376.5 556.7 376.7C570.8 376.8 572.2 376.8 573.2 376.3C574.8 375.5 575.6 374.2 577.1 369.3C578.9 363.7 579.7 362.1 581.5 361.3C582.8 360.6 583.3 360.6 601.1 360.7L619.3 360.8L620.4 362C621.1 362.8 621.8 364.1 622.3 365.7C623.4 369.2 625.4 374.2 626 375.1C627 376.8 627.3 376.8 644.9 376.6C653.9 376.6 661.5 376.5 661.8 376.4C662.1 376.3 662.5 375.8 662.7 375.2C663.1 374.4 662.9 373.8 661.6 369.5C660.7 366.9 659.7 364 659.2 363.1C658.8 362.2 657.8 359.8 657.1 357.6C656.3 355.4 655 352.1 654.3 350.1C652.9 346.4 649.7 337.1 648.3 332.8C647.2 329.3 644.3 321.6 643.4 319.7C643 318.9 642.1 316.7 641.5 314.8C639.1 307.7 635.2 297.1 633.5 293.2C633 292 632.5 290.7 632.4 290.3C632 289 628.7 280.6 627.5 277.9C626.9 276.6 626.3 274.9 626.1 274.2C625.5 272.4 622.6 265.1 622.1 264.3C621.1 262.7 621 262.7 601 262.7C586.2 262.7 582.2 262.8 581.4 263.2ZM599.8 299C599.5 299.4 599 300.3 598.8 301C598.1 304.1 596.2 309.9 595.4 311.6C595 312.6 594.2 315.1 593.7 317.2C593.2 319.2 592 322.9 591.1 325.3C588.6 331.7 588.6 331.9 589.2 332.9C589.5 333.4 590.1 333.9 590.6 334.1C592 334.6 609.7 334.5 610.8 333.9C612.3 333.1 612.5 331.6 611.5 329.5C611.1 328.8 610.6 327.3 610.3 326.2C609.7 323.4 607.7 317.1 605.5 310.7C604.5 307.8 603.3 304 602.9 302.3C601.9 298.5 601.1 297.7 599.8 299Z',
    // R
    'M679 263.1C678.4 263.2 677.7 263.7 677.3 264.2C676.6 265.1 676.6 265.1 676.8 319.3C676.9 378 676.8 374.6 678.6 376C679.4 376.5 680.3 376.6 694.4 376.6C710.8 376.7 710.8 376.7 711.6 374.7C711.9 374.1 712.1 367.6 712.2 356.2C712.6 335.2 711.9 337.3 717.9 337.3C722.3 337.3 724.5 337.7 725.7 338.7C726.6 339.4 728.4 342.4 731.8 349.1C732.8 351.1 735.5 356.3 737.8 360.6C745.6 375.6 745.4 375.3 748 376.2C749.6 376.7 780.4 376.7 781.6 376.2C783.8 375.2 783.1 373.5 772.6 353.3C770.4 349.2 768.1 344.9 767.4 343.6C765.4 340.2 763.3 335.3 763.3 334.2C763.3 332.7 764.2 331.7 767.2 330.2C773.9 326.9 779.9 318.3 781.9 308.9C782.8 305.2 782.9 297.2 782.2 293C780.1 279.6 770.3 268.8 757.3 265.8C755.3 265.3 752.7 264.6 751.6 264.2C750.4 263.8 748.8 263.3 748 263.2C746.2 262.8 680.3 262.8 679 263.1ZM713.4 289.4C712.3 290.2 712.1 291.6 712.1 297.4C712 309.1 712.4 311.1 715 311.7C716.5 312 733.9 311.5 736.7 311C744.3 309.8 748 302.8 744.9 296C743.7 293.5 742.2 292 739.4 290.4L737.2 289.1L725.6 289C715.7 289 714 289 713.4 289.4Z',
    // K
    'M804.6 263.2C802.6 264.2 802.7 260.8 802.7 319.6C802.7 380.1 802.5 375 805 376.1C807 376.9 835.1 376.9 836.3 376.1C837.8 375.1 837.9 374.3 837.9 362.5C837.9 349.8 837.9 349.8 840.9 347.3C841.8 346.5 844.8 343.8 847.5 341.2C850.3 338.6 852.8 336.3 853.3 336.1C854.8 335.3 856.3 336.5 858.6 340.4C859.2 341.5 860.6 343.6 861.6 345.2C862.6 346.7 864 349.1 864.6 350.5C865.3 351.9 866.5 354.1 867.3 355.5C869.1 358.2 871.6 362.3 875.7 369.4C877.2 372 878.8 374.5 879.2 374.9C880.6 376.5 880.6 376.5 900.4 376.6C922.7 376.7 921.2 377.1 918.6 371.9C917.8 370.4 916.4 368 915.4 366.5C914.3 365 912.2 361.6 910.5 359C908.8 356.4 905.5 351.3 903.1 347.7C900.7 344 897.7 339.4 896.6 337.5C893.2 331.9 889.4 325.8 888.9 325.3C888.7 325 887.3 322.7 885.9 320.2C884.5 317.8 882.6 314.5 881.7 313C879.9 310 879.6 308.8 880.6 307.4C881.3 306.4 884.4 302.9 890.2 296.7C895.7 290.8 898.2 288 900.8 284.6C904.5 279.8 906 278.2 912.1 271.9C915.4 268.4 918.2 265.4 918.4 265.1C918.8 264.5 918.4 263.5 917.7 263.2C916.7 262.8 879 262.7 877.8 263C876.7 263.4 873.4 266.9 869.5 271.9C867 275.2 865.4 277.1 861.4 281.7C860.1 283.1 857.6 286.1 855.9 288.3C854.1 290.5 852 293.1 851.2 294C850.4 294.9 848.4 297.3 846.8 299.4C843.2 303.9 840.4 306.8 839.7 306.8C839.4 306.8 838.9 306.5 838.5 306.2C838 305.6 837.9 304.7 837.8 285.5C837.7 263.1 837.8 264.2 835.4 263.2C833.7 262.4 806 262.5 804.6 263.2Z'
  ];
  // Monograma final centrado: cuadro redondeado + la B que lo atraviesa. Juntos
  // y con fill-rule evenodd, la B queda calada (como en el logotipo).
  var SQUARE = 'M303.9 100L696.1 100C712.1 100 725.1 113 725.1 129L725.1 511C725.1 527 712.1 540 696.1 540L303.9 540C287.9 540 274.9 527 274.9 511L274.9 129C274.9 113 287.9 100 303.9 100Z';
  var MARK_B = 'M418.1 159.1C368.3 159.2 315.9 159.3 301.8 159.4C287.6 159.4 275.8 159.4 274.9 159.2C274.9 159 274.9 159 274.9 197.1C274.9 235.2 274.9 235.2 274.9 234.9C276.5 234.6 527.4 234.6 531.3 235C541.2 235.9 545.8 237.5 549.9 241.6C553.3 245 554.7 248.6 555.3 255.4C556.1 265.1 553.4 272.3 547.5 276.3C544.6 278.2 539.9 280.1 535.8 280.9C528.9 282.2 533.5 282.1 446.5 282.2C358.2 282.3 365.2 282.2 364.5 283.8C364.2 284.3 364.2 306.8 364.2 383.7C364.2 478.6 364.2 482.9 364.6 483.7C364.9 484.1 365.3 484.6 365.7 484.7C366.5 485 426.8 485.3 436.4 485.1C444 484.9 444 484.9 444.7 484.2C445.4 483.5 445.4 483.5 445.5 421.5C445.6 363 445.7 359.5 446.1 358.8C446.3 358.3 446.8 357.8 447.1 357.6C448.4 356.9 537.9 357.2 542.9 357.9C551 359.1 552.6 359.5 556.1 361.2C565.5 365.8 570.4 375.3 569 386.3C567.7 396.4 560.5 404.3 549.7 407.2C542.4 409.1 538.7 409.4 517.6 409.4C498.5 409.4 499.2 409.3 498.4 410.9C498 411.7 498 414 498 447.3C498 485.6 497.9 484 499.3 484.8C500.1 485.3 541.5 485.3 547.7 484.8C556.7 484.1 566.7 482.7 572.4 481.4C574.8 480.9 578 480.2 579.4 479.9C583.1 479.1 588.3 477.4 594.1 475.1C606.7 470.1 616.7 463.7 626.4 454.2C632.2 448.5 634.9 445.3 638.7 439.7C644.6 430.7 648.5 421.8 651.1 411.1C655.6 392.9 654.6 373.7 648.3 358.1C642.6 344.1 632.7 331.8 618.8 321.4C614.5 318.2 614.5 317.9 618.6 313.6C626.9 304.8 632.4 296.6 635.5 288.2C639.8 276.9 641.4 268.7 641.7 257C642 248.1 641.3 240.4 639.6 232.2C639.1 229.8 636.3 221.1 634.8 217.3C629.8 204.9 619.4 191.5 608.2 183C591.5 170.4 571.7 162.8 548.9 160.4C534.1 158.8 534.8 158.8 418.1 159.1Z';
  // Caja del monograma final dentro del lienzo (BrandLoader usa la misma).
  var BOX = { x: 274.91, y: 100, w: 450.19, h: 440 };
  var VB = { w: 1000, h: 640 };
  var CX = VB.w / 2, CY = VB.h / 2;
  var N_OUT = 320, N_HOLE = 64; // puntos de muestreo por contorno
  var ABSORB = 0.3;             // tamaño al que se encogen las letras que recoge la B

  // ---- easings ---------------------------------------------------------------
  var clamp01 = function (x) { return x < 0 ? 0 : x > 1 ? 1 : x; };
  var win = function (t, a, b) { return clamp01((t - a) / (b - a)); };
  var eInOutQuad = function (x) { return x < 0.5 ? 2 * x * x : 1 - Math.pow(-2 * x + 2, 2) / 2; };
  var eInOutCubic = function (x) { return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2; };
  var eInOutQuart = function (x) { return x < 0.5 ? 8 * x * x * x * x : 1 - Math.pow(-2 * x + 2, 4) / 2; };
  var eInOutQuint = function (x) { return x < 0.5 ? 16 * x * x * x * x * x : 1 - Math.pow(-2 * x + 2, 5) / 2; };
  var eInOutSine = function (x) { return -(Math.cos(Math.PI * x) - 1) / 2; };
  var eOutCubic = function (x) { return 1 - Math.pow(1 - x, 3); };

  // ---- líneas de tiempo (segundos) -------------------------------------------
  //   reveal  el nombre se escribe          gather  las letras se recogen en la B
  //   morph   la B viaja y cambia de forma  square  aparece el cuadro
  //   carve   la B se calca (queda hueca)   shine   reflejo azul
  var PRESETS = {
    // v1 · Suave: fases encadenadas sin pausas, curvas cúbicas
    suave: {
      reveal: 0.65, gather: [0.65, 1.3], morph: [0.78, 1.36], square: [0.98, 1.3], carve: [1.22, 1.5],
      shine: [1.54, 2.0], exitAt: 2.0, exitDur: 0.35, exitScale: 0.9, stagger: 0.03, rise: 10, smooth: 5,
      ease: { reveal: eInOutQuad, riseE: eOutCubic, move: eInOutCubic, shape: eInOutCubic, fade: eInOutSine, shine: eInOutSine, exit: eInOutCubic }
    },
    // v2 · Ágil: misma idea, cada cambio más decidido (curvas quínticas)
    agil: {
      reveal: 0.52, gather: [0.58, 1.0], morph: [0.66, 1.1], square: [0.84, 1.04], carve: [1.0, 1.22],
      shine: [1.32, 1.82], exitAt: 1.95, exitDur: 0.32, exitScale: 0.9, stagger: 0.018, rise: 12, smooth: 6,
      ease: { reveal: eInOutSine, riseE: eOutCubic, move: eInOutQuint, shape: eInOutQuint, fade: eInOutSine, shine: eInOutSine, exit: eInOutQuart }
    }
  };
  var BREATH = { period: 3.2, amp: 0.028 };            // respiración en espera
  var RM = { fadeIn: 0.3, minHold: 0.7, exitDur: 0.3 }; // alternativa con movimiento reducido
  var DEFAULTS = {
    container: null, preset: 'agil', background: '#0A0A0A', glow: '#0066FF', ink: '#FFFFFF', autoReady: true,
    minTime: null, maxWait: 10, reducedMotion: 'auto', speed: 1, rush: 1, zIndex: 9999,
    removeOnDone: true, onDone: null
  };

  // ---- utilidades -----------------------------------------------------------
  var fmt = function (n) { return Math.round(n * 100) / 100; };
  var bbox = function (pts) {
    var b = { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity };
    for (var i = 0; i < pts.length; i++) { var p = pts[i]; if (p[0] < b.minX) b.minX = p[0]; if (p[0] > b.maxX) b.maxX = p[0]; if (p[1] < b.minY) b.minY = p[1]; if (p[1] > b.maxY) b.maxY = p[1]; }
    return b;
  };
  var center = function (b) { return [(b.minX + b.maxX) / 2, (b.minY + b.maxY) / 2]; };
  var area = function (pts) { var s = 0; for (var i = 0, n = pts.length; i < n; i++) { var p = pts[i], q = pts[(i + 1) % n]; s += p[0] * q[1] - q[0] * p[1]; } return s / 2; };
  var flat = function (arrs) { return [].concat.apply([], arrs); };
  var splitRings = function (d) { return d.trim().split(/(?=M)/).map(function (s) { return s.trim(); }).filter(Boolean); };
  // Rota el contorno origen para que cada punto quede frente al punto más cercano del destino
  var rotateToFit = function (src, tgt) {
    var n = src.length, best = Infinity, bestO = 0;
    for (var o = 0; o < n; o++) {
      var sum = 0;
      for (var i = 0; i < n; i++) { var a = src[(i + o) % n], b = tgt[i]; var dx = a[0] - b[0], dy = a[1] - b[1]; sum += dx * dx + dy * dy; if (sum > best) break; }
      if (sum < best) { best = sum; bestO = o; }
    }
    var out = new Array(n);
    for (var j = 0; j < n; j++) out[j] = src[(j + bestO) % n];
    return out;
  };
  var boxSmooth = function (xs, ys, h) { // media móvil circular (suma acumulada, O(n))
    var n = xs.length, px = new Float64Array(3 * n + 1), py = new Float64Array(3 * n + 1);
    for (var i = 0; i < 3 * n; i++) { px[i + 1] = px[i] + xs[i % n]; py[i + 1] = py[i] + ys[i % n]; }
    var w = 2 * h + 1, ox = new Array(n), oy = new Array(n);
    for (var k = 0; k < n; k++) { var a = k + n - h, b = k + n + h + 1; ox[k] = (px[b] - px[a]) / w; oy[k] = (py[b] - py[a]) / w; }
    return [ox, oy];
  };
  // Muestreo de trazados en JS puro: n puntos equiespaciados por longitud de arco
  // (como getPointAtLength, pero recorriendo cada contorno una sola vez).
  var CUBIC_STEPS = 24;
  var TOKEN = /[MLCZmlcz]|[-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?/g;
  var flattenPath = function (d) { // solo M, L, C y Z absolutos (los de este logotipo)
    var tk = d.match(TOKEN) || [], pts = [], i = 0, cmd = '', x = 0, y = 0, sx = 0, sy = 0;
    var num = function () { return parseFloat(tk[i++]); };
    while (i < tk.length) {
      if (/[A-Za-z]/.test(tk[i])) cmd = tk[i++].toUpperCase();
      if (cmd === 'M') { x = sx = num(); y = sy = num(); pts.push([x, y]); cmd = 'L'; }
      else if (cmd === 'L') { x = num(); y = num(); pts.push([x, y]); }
      else if (cmd === 'C') {
        var x1 = num(), y1 = num(), x2 = num(), y2 = num(), x3 = num(), y3 = num();
        for (var s = 1; s <= CUBIC_STEPS; s++) {
          var u = s / CUBIC_STEPS, v = 1 - u, a = v * v * v, b = 3 * v * v * u, c = 3 * v * u * u, e = u * u * u;
          pts.push([a * x + b * x1 + c * x2 + e * x3, a * y + b * y1 + c * y2 + e * y3]);
        }
        x = x3; y = y3;
      } else if (cmd === 'Z') { pts.push([sx, sy]); x = sx; y = sy; cmd = ''; }
      else i++;
    }
    return pts;
  };
  var samplePath = function (d, n) {
    var pts = flattenPath(d), m = pts.length, cum = new Float64Array(m);
    for (var k = 1; k < m; k++) { var dx = pts[k][0] - pts[k - 1][0], dy = pts[k][1] - pts[k - 1][1]; cum[k] = cum[k - 1] + Math.sqrt(dx * dx + dy * dy); }
    var L = cum[m - 1], out = new Array(n), j = 1;
    for (var i = 0; i < n; i++) {
      var at = L * i / n;
      while (j < m - 1 && cum[j] < at) j++;
      var seg = cum[j] - cum[j - 1], f = seg > 0 ? (at - cum[j - 1]) / seg : 0, p = pts[j - 1], q = pts[j];
      out[i] = [p[0] + (q[0] - p[0]) * f, p[1] + (q[1] - p[1]) * f];
    }
    return out;
  };
  var hex = function (h) { var m = /^#?([0-9a-f]{6})$/i.exec(String(h).trim()); return m ? parseInt(m[1], 16) : null; };
  var shade = function (h, amt) { // aclara (>0) u oscurece (<0) un color hex
    var n = hex(h);
    if (n === null) return h;
    var r = n >> 16, g = (n >> 8) & 255, b = n & 255;
    var f = function (c) { return Math.max(0, Math.min(255, Math.round(c + (amt > 0 ? (255 - c) * amt : c * amt)))); };
    return '#' + ((1 << 24) + (f(r) << 16) + (f(g) << 8) + f(b)).toString(16).slice(1).toUpperCase();
  };
  var rgba = function (h, a) {
    var n = hex(h);
    if (n === null) n = 0x0066ff;
    return 'rgba(' + (n >> 16) + ',' + ((n >> 8) & 255) + ',' + (n & 255) + ',' + a + ')';
  };
  // Fondo: halo azul detrás del monograma sobre negro con una luz radial sutil.
  // BrandLoader (src/components/brand/BrandLoader.tsx) repite este mismo valor.
  var backdrop = function (bg, glow) {
    return 'radial-gradient(circle at 50% 50%, ' + rgba(glow, 0.24) + ' 0, ' + rgba(glow, 0.08) + ' 26vmin, ' + rgba(glow, 0) + ' 48vmin), ' +
      'radial-gradient(120% 90% at 50% 46%, ' + shade(bg, 0.06) + ' 0%, ' + bg + ' 52%, ' + shade(bg, -0.1) + ' 100%)';
  };
  var uid = 0;

  // ---- instancia -------------------------------------------------------------
  function Intro(opts) {
    this.o = Object.assign({}, DEFAULTS, opts || {});
    this.tl = PRESETS[this.o.preset] || PRESETS.agil;
    if (this.o.minTime == null) this.o.minTime = this.tl.exitAt;
    this.id = 'bi' + (++uid);
    this.state = 'playing';
    this.t = 0; this.scale = 1; this.isReady = false; this.exitStart = null; this.exitFrom = 1;
    this.morphing = false; this.settled = false; this.shineOn = false; this.raf = 0;
    this.rm = this.o.reducedMotion === 'auto'
      ? !!(global.matchMedia && global.matchMedia('(prefers-reduced-motion: reduce)').matches)
      : !!this.o.reducedMotion;
    this._tick = this._tick.bind(this);
    this._container();
    this._geometry();
    this._dom();
    document.documentElement.classList.add('bismark-intro-active');
    this._start();
    if (this.o.autoReady) {
      if (document.readyState === 'complete') this.ready();
      else global.addEventListener('load', this.ready.bind(this), { once: true });
    }
    if (this.o.maxWait > 0) this.maxTimer = setTimeout(this.ready.bind(this), this.o.maxWait * 1000);
  }

  Intro.prototype._container = function () {
    var c = this.o.container;
    if (typeof c === 'string') c = document.querySelector(c);
    this.created = !c;
    if (!c) { c = document.createElement('div'); (document.body || document.documentElement).appendChild(c); }
    this.el = c;
    var s = c.style;
    s.position = 'fixed'; s.top = s.right = s.bottom = s.left = '0'; s.zIndex = String(this.o.zIndex);
    s.display = 'flex'; s.alignItems = 'center'; s.justifyContent = 'center'; s.margin = '0'; s.padding = '0';
    s.background = this.o.background;
    s.background = backdrop(this.o.background, this.o.glow);
    s.opacity = '1'; s.willChange = 'opacity';
  };

  Intro.prototype._geometry = function () {
    if (this.rm) return; // la versión de movimiento reducido no morfea
    var rings = LETTERS.map(function (d) { return splitRings(d).map(function (r, i) { return samplePath(r, i ? N_HOLE : N_OUT); }); });
    this.wb = bbox(flat(rings.map(function (r) { return r[0]; })));
    this.glyphBox = rings.map(function (r) { return bbox(r[0]); });
    // La B de la palabra viaja a la B del monograma (contorno exterior); sus
    // dos huecos se cierran por el camino.
    var tgt = samplePath(MARK_B, N_OUT);
    var qc = center(bbox(tgt));
    var tRel = tgt.map(function (p) { return [p[0] - qc[0], p[1] - qc[1]]; });
    var tSign = area(tRel) >= 0 ? 1 : -1;
    var c0 = center(this.glyphBox[0]);
    var rel = function (p) { return [p[0] - c0[0], p[1] - c0[1]]; };
    var outer = rings[0][0].map(rel);
    if ((area(outer) >= 0 ? 1 : -1) !== tSign) outer.reverse();
    var data = [{ src: rotateToFit(outer, tRel), tgt: tRel }];
    for (var h = 1; h < rings[0].length; h++) {
      var hole = rings[0][h].map(rel);
      if ((area(hole) >= 0 ? 1 : -1) === tSign) hole.reverse(); // sentido opuesto → agujero con nonzero
      data.push({ src: hole, tgt: null });
    }
    this.B = { c0: c0, qc: qc, rings: data };
    // I, S, M, A, R y K: se recogen en la B mientras ella viaja.
    this.rest = [];
    for (var i = 1; i < LETTERS.length; i++) this.rest.push({ i: i, c: center(this.glyphBox[i]) });
  };

  Intro.prototype._dom = function () {
    var id = this.id, ink = this.o.ink;
    var wrap = document.createElement('div');
    var svg;
    var open = '<svg xmlns="' + NS + '" viewBox="0 0 ' + VB.w + ' ' + VB.h + '" aria-hidden="true" focusable="false">';
    if (this.rm) {
      wrap.innerHTML = open + '<path d="' + SQUARE + MARK_B + '" fill="' + ink + '" fill-rule="evenodd"/></svg>';
      svg = wrap.firstElementChild;
      svg.style.opacity = '0';
    } else {
      var wb = this.wb, glow = this.o.glow;
      var stop = function (o, a, c) { return '<stop offset="' + o + '" stop-color="' + (c || '#ffffff') + '" stop-opacity="' + a + '"/>'; };
      var sky = shade(glow, 0.35);
      wrap.innerHTML =
        open +
        '<defs>' +
          // Barrido que escribe el nombre de izquierda a derecha
          '<linearGradient id="' + id + '-wg" gradientUnits="userSpaceOnUse" x1="' + fmt(wb.minX - 300) + '" y1="0" x2="' + fmt(wb.minX - 170) + '" y2="0"><stop offset="0" stop-color="#fff"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient>' +
          '<mask id="' + id + '-wm" maskUnits="userSpaceOnUse" x="-4000" y="-4000" width="9000" height="9000"><rect x="-4000" y="-4000" width="9000" height="9000" fill="url(#' + id + '-wg)"/></mask>' +
          // Hueco de la B dentro del cuadro (sigue a la B en cada cuadro)
          '<mask id="' + id + '-hm" maskUnits="userSpaceOnUse" x="0" y="0" width="' + VB.w + '" height="' + VB.h + '"><rect width="' + VB.w + '" height="' + VB.h + '" fill="#fff"/><path id="' + id + '-hole" d="" fill="#000"/></mask>' +
          // El reflejo solo se ve dentro del monograma
          '<clipPath id="' + id + '-cc"><path d="' + SQUARE + MARK_B + '" clip-rule="evenodd"/></clipPath>' +
          '<linearGradient id="' + id + '-sg" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="1" y2="0">' +
            stop(0, 0, sky) + stop(0.3, 0.12, sky) + stop(0.42, 0.5, sky) + stop(0.5, 0.9, shade(glow, 0.55)) +
            stop(0.58, 0.5, sky) + stop(0.7, 0.12, sky) + stop(1, 0, sky) +
          '</linearGradient>' +
          '<linearGradient id="' + id + '-sg2" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="1" y2="0">' +
            stop(0, 0, sky) + stop(0.5, 0.6, sky) + stop(1, 0, sky) +
          '</linearGradient>' +
        '</defs>' +
        '<g id="' + id + '-sq" opacity="0" mask="url(#' + id + '-hm)"><path id="' + id + '-sqp" d="' + SQUARE + '" fill="' + ink + '"/></g>' +
        '<g id="' + id + '-word" mask="url(#' + id + '-wm)">' +
          LETTERS.map(function (d, i) { return '<path id="' + id + '-p' + i + '" d="' + d + '" fill="' + ink + '" fill-rule="evenodd"/>'; }).join('') +
        '</g>' +
        '<path id="' + id + '-mark" d="' + SQUARE + MARK_B + '" fill="' + ink + '" fill-rule="evenodd" display="none"/>' +
        '<g id="' + id + '-shine" clip-path="url(#' + id + '-cc)" opacity="0">' +
          '<rect x="0" y="0" width="' + VB.w + '" height="' + VB.h + '" fill="url(#' + id + '-sg)"/>' +
          '<rect x="0" y="0" width="' + VB.w + '" height="' + VB.h + '" fill="url(#' + id + '-sg2)"/>' +
        '</g>' +
        '</svg>';
      svg = wrap.firstElementChild;
      var q = function (s) { return svg.querySelector('#' + id + '-' + s); };
      this.wipe = q('wg');
      this.hole = q('hole');
      this.sqG = q('sq');
      this.sqP = q('sqp');
      this.wordG = q('word');
      this.markEl = q('mark');
      this.shineG = q('shine');
      this.shineGrad = q('sg');
      this.shineGrad2 = q('sg2');
      this.els = LETTERS.map(function (_, i) { return q('p' + i); });
      for (var k = 0; k < this.rest.length; k++) this.rest[k].el = this.els[this.rest[k].i];
    }
    svg.style.display = 'block';
    svg.style.width = '72vw';
    svg.style.width = 'clamp(280px, min(72vw, 118vh), 780px)';
    svg.style.height = 'auto';
    svg.style.transformOrigin = '50% 50%';
    svg.style.willChange = 'transform';
    this.el.appendChild(svg);
    this.svg = svg;
  };

  Intro.prototype._start = function () {
    this.last = performance.now();
    this.raf = requestAnimationFrame(this._tick);
  };

  Intro.prototype._tick = function (now) {
    var dt = Math.min(0.05, (now - this.last) / 1000); // sin saltos al volver de otra pestaña
    this.last = now;
    var sp = this.o.speed;
    // La página ya está lista y la salida aún no puede empezar: acelerar el resto.
    if (this.isReady && this.exitStart === null && this.t < this.o.minTime) sp *= this.o.rush;
    this.t += dt * sp;
    this._render(this.t);
    if (this.state !== 'done') this.raf = requestAnimationFrame(this._tick);
  };

  Intro.prototype._render = function (t) {
    if (this.rm) return this._renderReduced(t);
    if (t < this.tl.reveal) this._reveal(t);
    else {
      if (!this.morphing) this._beginMorph();
      if (!this.settled) this._morph(t);
    }
    this._shine(t);
    this._exitOrHold(t);
  };

  // 1) El nombre se escribe de izquierda a derecha (cada letra sube un poco al aparecer)
  Intro.prototype._reveal = function (t) {
    var S = 130, wb = this.wb, tl = this.tl;
    var p = tl.ease.reveal(t / tl.reveal);
    var X = (wb.minX - S) + ((wb.maxX + 6) - (wb.minX - S)) * p;
    this.wipe.setAttribute('x1', fmt(X)); this.wipe.setAttribute('x2', fmt(X + S));
    for (var i = 0; i < this.els.length; i++) {
      var g = this.glyphBox[i];
      var local = clamp01((X - (g.minX - S)) / (g.maxX - g.minX + S));
      var rise = tl.rise * (1 - tl.ease.riseE(local));
      this.els[i].setAttribute('transform', rise > 0.05 ? 'translate(0 ' + fmt(rise) + ')' : '');
    }
  };

  Intro.prototype._beginMorph = function () {
    this.morphing = true;
    this.wordG.removeAttribute('mask');
    for (var i = 0; i < this.els.length; i++) this.els[i].removeAttribute('transform');
    this.els[0].setAttribute('fill-rule', 'nonzero');
  };

  // 2) Las letras se recogen en la B; la B viaja al centro y toma la forma de la
  //    B del monograma; el cuadro aparece y la B se calca en él.
  Intro.prototype._morph = function (t) {
    var tl = this.tl, B = this.B;
    var v = tl.ease.move(win(t, tl.morph[0], tl.morph[1]));
    var u = tl.ease.shape(win(t, tl.morph[0], tl.morph[1]));
    var px = B.c0[0] + (B.qc[0] - B.c0[0]) * v, py = B.c0[1] + (B.qc[1] - B.c0[1]) * v;
    var uh = clamp01(u / 0.5); // los huecos de la B se cierran antes de acabar
    var sm = Math.round(tl.smooth * Math.sin(Math.PI * u)); // a mitad de camino la forma se suaviza
    var d = '';
    for (var r = 0; r < B.rings.length; r++) {
      var src = B.rings[r].src, tgt = B.rings[r].tgt, n = src.length, xs = new Array(n), ys = new Array(n);
      for (var k = 0; k < n; k++) {
        var a = src[k];
        if (tgt) { var b = tgt[k]; xs[k] = px + a[0] + (b[0] - a[0]) * u; ys[k] = py + a[1] + (b[1] - a[1]) * u; }
        else { xs[k] = px + a[0] * (1 - uh); ys[k] = py + a[1] * (1 - uh); }
      }
      if (tgt && sm > 0) { var o = boxSmooth(xs, ys, sm); xs = o[0]; ys = o[1]; }
      var s = '';
      for (var j = 0; j < n; j++) s += (j ? 'L' : 'M') + xs[j].toFixed(1) + ' ' + ys[j].toFixed(1);
      d += s + 'Z';
    }
    this.els[0].setAttribute('d', d);
    this.hole.setAttribute('d', d);

    var lastGather = tl.gather[1] + this.rest.length * tl.stagger;
    for (var i = 0; i < this.rest.length; i++) {
      var R = this.rest[i], st = (i + 1) * tl.stagger;
      var w = tl.ease.move(win(t, tl.gather[0] + st, tl.gather[1] + st));
      var sc = 1 - (1 - ABSORB) * w;
      var tx = R.c[0] + (px - R.c[0]) * w, ty = R.c[1] + (py - R.c[1]) * w;
      R.el.setAttribute('transform', 'translate(' + fmt(tx) + ' ' + fmt(ty) + ') scale(' + sc.toFixed(4) + ') translate(' + fmt(-R.c[0]) + ' ' + fmt(-R.c[1]) + ')');
      R.el.setAttribute('opacity', (1 - clamp01((w - 0.3) / 0.55)).toFixed(3));
    }

    var f = tl.ease.fade(win(t, tl.square[0], tl.square[1]));
    this.sqG.setAttribute('opacity', f.toFixed(3));
    var z = 0.94 + 0.06 * f;
    this.sqP.setAttribute('transform', 'translate(' + CX + ' ' + CY + ') scale(' + z.toFixed(4) + ') translate(' + (-CX) + ' ' + (-CY) + ')');
    var c = tl.ease.fade(win(t, tl.carve[0], tl.carve[1]));
    this.els[0].setAttribute('opacity', (1 - c).toFixed(3));

    if (t >= tl.carve[1] && t >= tl.morph[1] && t >= lastGather && t >= tl.square[1]) this._settle();
  };

  Intro.prototype._settle = function () { // trazado exacto del monograma
    this.settled = true;
    this.markEl.removeAttribute('display');
    this.sqG.setAttribute('display', 'none');
    this.wordG.setAttribute('display', 'none');
  };

  // 3) Reflejo diagonal azul dentro del monograma: un haz principal y, detrás, un
  //    segundo haz fino, como el doble reflejo de una superficie pulida.
  Intro.prototype._shine = function (t) {
    var a = this.tl.shine[0], b = this.tl.shine[1];
    if (t < a || t > b) { if (this.shineOn) { this.shineG.setAttribute('opacity', '0'); this.shineOn = false; } return; }
    if (!this.shineOn) { this.shineG.setAttribute('opacity', '1'); this.shineOn = true; }
    var p = this.tl.ease.shine(win(t, a, b));
    var W = 240, th = 24 * Math.PI / 180, dx = Math.cos(th), dy = Math.sin(th);
    var reach = Math.tan(th) * BOX.h / 2;
    var from = BOX.x - W / 2 - reach, to = BOX.x + BOX.w + W / 2 + reach;
    var cx = from + (to - from) * p, cy = CY;
    var set = function (g, c, w) {
      g.setAttribute('x1', fmt(c - dx * w / 2)); g.setAttribute('y1', fmt(cy - dy * w / 2));
      g.setAttribute('x2', fmt(c + dx * w / 2)); g.setAttribute('y2', fmt(cy + dy * w / 2));
    };
    set(this.shineGrad, cx, W);
    set(this.shineGrad2, cx - 70, 34);
  };

  // 4) Salida coordinada, o respiración mientras la página termina de cargar
  Intro.prototype._exitOrHold = function (t) {
    var tl = this.tl;
    if (this.exitStart === null) {
      if (this.isReady && t >= this.o.minTime) { this.exitStart = t; this.exitFrom = this.scale; this.state = 'exiting'; }
      else if (t >= tl.exitAt) {
        this.state = 'holding';
        var u = (t - tl.exitAt) / BREATH.period;
        this.scale = 1 + BREATH.amp * 0.5 * (1 - Math.cos(2 * Math.PI * u));
        this.svg.style.transform = 'scale(' + this.scale.toFixed(4) + ')';
        return;
      } else return;
    }
    var e = tl.ease.exit(win(t, this.exitStart, this.exitStart + tl.exitDur));
    this.scale = this.exitFrom + (tl.exitScale - this.exitFrom) * e;
    this.svg.style.transform = 'scale(' + this.scale.toFixed(4) + ')';
    this.el.style.opacity = (1 - e).toFixed(3);
    if (e >= 1) this._finish();
  };

  Intro.prototype._renderReduced = function (t) {
    this.svg.style.opacity = eOutCubic(win(t, 0, RM.fadeIn)).toFixed(3);
    if (this.exitStart === null) {
      if (this.isReady && t >= RM.minHold) { this.exitStart = t; this.state = 'exiting'; }
      else { this.state = t >= RM.minHold ? 'holding' : 'playing'; return; }
    }
    var e = eInOutSine(win(t, this.exitStart, this.exitStart + RM.exitDur));
    this.el.style.opacity = (1 - e).toFixed(3);
    if (e >= 1) this._finish();
  };

  Intro.prototype._finish = function () {
    this.state = 'done';
    cancelAnimationFrame(this.raf);
    clearTimeout(this.maxTimer);
    document.documentElement.classList.remove('bismark-intro-active');
    if (this.o.removeOnDone && this.el.parentNode) this.el.parentNode.removeChild(this.el);
    else this.el.style.display = 'none';
    try { document.dispatchEvent(new CustomEvent('bismark-intro:done', { detail: { intro: this } })); } catch (e) {}
    if (typeof this.o.onDone === 'function') this.o.onDone(this);
  };

  // ---- API pública -----------------------------------------------------------
  Intro.prototype.ready = function () { this.isReady = true; return this; };

  Intro.prototype.replay = function (opts) { // solo para demostraciones
    var keepReady = opts && opts.keepReady;
    cancelAnimationFrame(this.raf);
    if (this.svg && this.svg.parentNode) this.svg.parentNode.removeChild(this.svg);
    this.t = 0; this.scale = 1; this.exitStart = null; this.exitFrom = 1;
    this.morphing = false; this.settled = false; this.shineOn = false; this.state = 'playing';
    if (!keepReady) this.isReady = false;
    if (!this.el.parentNode) (document.body || document.documentElement).appendChild(this.el);
    this.el.style.display = 'flex'; this.el.style.opacity = '1';
    this._dom();
    document.documentElement.classList.add('bismark-intro-active');
    this._start();
    return this;
  };

  Intro.prototype.destroy = function () {
    cancelAnimationFrame(this.raf);
    clearTimeout(this.maxTimer);
    this.state = 'done';
    document.documentElement.classList.remove('bismark-intro-active');
    if (this.created) { if (this.el.parentNode) this.el.parentNode.removeChild(this.el); }
    else { this.el.innerHTML = ''; this.el.style.display = 'none'; }
  };

  function mount(opts) {
    var o = opts || {};
    if (!document.body && !(o.container instanceof Element)) {
      // script en <head>: esperamos al body para poder montar el overlay
      var pending = { _q: [], ready: function () { pending._q.push('ready'); return pending; }, state: 'init' };
      document.addEventListener('DOMContentLoaded', function () {
        var inst = new Intro(o);
        if (pending._q.length) inst.ready();
        Object.assign(pending, { ready: inst.ready.bind(inst), replay: inst.replay.bind(inst), destroy: inst.destroy.bind(inst), instance: inst });
      }, { once: true });
      return pending;
    }
    return new Intro(o);
  }

  global.BismarkIntro = { mount: mount, presets: PRESETS, box: BOX, version: '1.0.0' };
})(typeof window !== 'undefined' ? window : this);
