import types
import torch.nn as nn

from modules.transformation import TPS_SpatialTransformerNetwork
from modules.feature_extraction import ResNet_FeatureExtractor
from modules.sequence_modeling import BidirectionalLSTM


class Model(nn.Module):
    """
    EasyOCR custom recognition model wrapper aligned with DTRB (TPS-ResNet-BiLSTM-CTC).
    Signature must match EasyOCR's custom loader.
    """
    def __init__(self, input_channel, output_channel, hidden_size, num_class):
        super().__init__()

        opt = types.SimpleNamespace(
            Transformation="TPS",
            FeatureExtraction="ResNet",
            SequenceModeling="BiLSTM",
            Prediction="CTC",
            num_fiducial=20,
            imgH=32,
            imgW=100,
            input_channel=input_channel,
            output_channel=output_channel,
            hidden_size=hidden_size,
            num_class=num_class,
            batch_max_length=25,
        )

        self.opt = opt

        # Transformation
        self.Transformation = TPS_SpatialTransformerNetwork(
            F=opt.num_fiducial,
            I_size=(opt.imgH, opt.imgW),
            I_r_size=(opt.imgH, opt.imgW),
            I_channel_num=opt.input_channel,
        )

        # Feature extraction
        self.FeatureExtraction = ResNet_FeatureExtractor(opt.input_channel, opt.output_channel)
        self.FeatureExtraction_output = opt.output_channel
        self.AdaptiveAvgPool = nn.AdaptiveAvgPool2d((None, 1))

        # Sequence modeling
        self.SequenceModeling = nn.Sequential(
            BidirectionalLSTM(self.FeatureExtraction_output, opt.hidden_size, opt.hidden_size),
            BidirectionalLSTM(opt.hidden_size, opt.hidden_size, opt.hidden_size),
        )
        self.SequenceModeling_output = opt.hidden_size

        # Prediction (CTC)
        self.Prediction = nn.Linear(self.SequenceModeling_output, opt.num_class)

    def forward(self, input, text):
        # Transformation
        input = self.Transformation(input)

        # Feature extraction
        visual_feature = self.FeatureExtraction(input)
        visual_feature = self.AdaptiveAvgPool(visual_feature.permute(0, 3, 1, 2))
        visual_feature = visual_feature.squeeze(3)

        # Sequence modeling
        contextual_feature = self.SequenceModeling(visual_feature)

        # Prediction
        prediction = self.Prediction(contextual_feature.contiguous())
        return prediction
